// Generic room: lobby, players, host, scores, one phase timer. Game modules plug in start/act/view.
'use strict';
class Room {
  constructor(code, game, send, hooks) {
    this.code = code; this.game = game; this.send = send; this.hooks = hooks || {};
    this.players = []; this.hostId = null; this.phase = 'lobby'; this.g = null;
    this.timer = null; this.deadline = 0; this.total = 0; this.hideTimer = false; this.winners = [];
    this.opts = Object.assign({}, game.defaults || {});
  }
  P(id) { return this.players.find((p) => p.id === id) || null; }
  active() { return this.players.filter((p) => !p.spec); }
  seats() { return this.players.filter((p) => !p.watch).length; }   // players who want to be dealt in
  live() { return this.players.filter((p) => !p.spec && p.connected); }
  fixHost() {
    const h = this.P(this.hostId);
    if (h && (h.connected || h.sat)) return;
    const n = this.players.find((p) => p.connected || p.sat);
    this.hostId = n ? n.id : (this.players[0] ? this.players[0].id : null);
  }
  join(u) {
    let p = this.P(u.id);
    if (p) { if (!p.sat) p.connected = true; p.name = u.name; p.avatar = u.avatar; }
    else {
      // every seat taken: come in as a watcher instead of being turned away (watchers are capped too)
      const full = this.seats() >= this.game.max;
      if (this.players.length >= this.game.max + 12) return { ok: false, error: 'That room is full.' };
      p = { id: u.id, name: u.name, avatar: u.avatar, connected: true, score: 0, spec: this.phase !== 'lobby' || full, watch: full, sat: false };
      this.players.push(p);
    }
    this.fixHost(); this.sync();
    return { ok: true };
  }
  leave(id) {
    const p = this.P(id); if (!p) return;
    if (this.phase === 'lobby' || p.spec) this.players = this.players.filter((x) => x.id !== id);
    else if (p.sat) p.sat = false;   // already out of the game, now out of the room too
    else { p.connected = false; this.gameLeave(p); }
    this.fixHost(); this.sync();
  }
  setConnected(id, on) {
    const p = this.P(id); if (!p) return;
    if (!on && (this.phase === 'lobby' || p.spec)) return this.leave(id);
    if (p.sat) { if (!on) p.sat = false; this.fixHost(); this.sync(); return; }
    p.connected = !!on;
    if (!on) this.gameLeave(p);
    this.fixHost(); this.sync();
  }
  gameLeave(p) { if (this.phase === 'play' && this.game.leave) { try { this.game.leave(this, p); } catch (e) { console.error(e); } } }
  act(id, a) {
    const p = this.P(id);
    if (!p || !a || typeof a.type !== 'string') return;
    const host = id === this.hostId;
    if (a.type === 'start') {
      if (host && this.phase === 'lobby' && this.seats() >= this.game.min) {
        this.players.forEach((x) => { x.score = 0; x.spec = !!x.watch; x.sat = false; });
        this.phase = 'play'; this.g = {}; this.winners = [];
        if (this.hooks.start) this.hooks.start(this.active().map((x) => x.id), this.players.length - this.active().length);
        this.game.start(this); this.sync();
      }
      return;
    }
    if (a.type === 'again') {
      if (host && this.phase === 'end') {
        this.timerClear(); this.phase = 'lobby'; this.g = null;
        this.players = this.players.filter((x) => x.connected || x.sat);
        this.players.forEach((x) => { if (x.sat) { x.sat = false; x.connected = true; } x.spec = !!x.watch; });
        this.fixHost(); this.sync();
      }
      return;
    }
    if (a.type === 'watch') {
      // Watch without leaving the room. In the lobby it is instant. Mid-game, sitting out is handled exactly like a
      // dropped connection (the path every game already copes with), except the player keeps getting the spectator view.
      if (a.on) {
        p.watch = true;
        if (this.phase === 'lobby') p.spec = true;
        else if (this.phase === 'play' && !p.spec && !p.sat) { p.sat = true; p.connected = false; this.gameLeave(p); }
      } else if (p.watch) {
        if (this.seats() >= this.game.max) return this.to(id, { type: 'kit-toast', m: 'Every seat is taken right now.' });
        p.watch = false;
        if (this.phase === 'lobby') p.spec = false;   // mid-game they are dealt in when the next game starts
      }
      this.fixHost(); this.sync();
      return;
    }
    if (a.type === 'kick') {
      if (host && this.phase === 'lobby' && a.id !== id && this.P(a.id)) {
        if (this.hooks.kick) this.hooks.kick(a.id);
        this.players = this.players.filter((x) => x.id !== a.id); this.sync();
      }
      return;
    }
    if (this.phase === 'play' && !p.spec && !p.sat) {
      try { this.game.act(this, p, a); } catch (e) { console.error('[' + this.game.id + ']', e); }
    }
  }
  timerSet(ms, fn) {
    this.timerClear();
    this.deadline = Date.now() + ms; this.total = ms;
    this.timer = setTimeout(() => { this.timer = null; try { fn(); } catch (e) { console.error('[' + this.game.id + ' timer]', e); } }, ms);
  }
  timerClear() { if (this.timer) clearTimeout(this.timer); this.timer = null; this.deadline = 0; this.total = 0; }
  finish(winnerIds) {
    this.timerClear(); this.hideTimer = false;
    if (!winnerIds) {
      const top = Math.max.apply(null, this.active().map((p) => p.score).concat([0]));
      winnerIds = this.active().filter((p) => p.score === top && top > 0).map((p) => p.id);
    }
    this.winners = winnerIds; this.phase = 'end';
    if (this.hooks.finish) this.hooks.finish(this.active().map((p) => p.id), winnerIds);
    this.sync();
  }
  view(id) {
    const me = this.P(id) || {};
    return {
      code: this.code, game: this.game.id, title: this.game.name, phase: this.phase, hostId: this.hostId,
      min: this.game.min, max: this.game.max, seats: this.seats(), winners: this.winners,
      remaining: this.deadline && !this.hideTimer ? Math.max(0, this.deadline - Date.now()) : 0, total: this.hideTimer ? 0 : this.total,
      players: this.players.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, connected: p.connected || !!p.sat, score: p.score, spec: p.spec || !!p.sat, watch: !!p.watch })),
      you: { id: id, host: id === this.hostId, spec: !!me.spec || !!me.sat, watch: !!me.watch },
      g: this.phase !== 'lobby' && this.g ? this.safeView(id, !me.id || !!me.spec || !!me.sat) : null
    };
  }
  safeView(id, spec) { try { return this.game.view(this, id, spec); } catch (e) { console.error('[' + this.game.id + ' view]', e); return null; } }
  sync() { this.players.forEach((p) => { if (p.connected || p.sat) this.send(p.id, { t: 'state', v: this.view(p.id) }); }); }
  event(e, except) { this.players.forEach((p) => { if ((p.connected || p.sat) && p.id !== except) this.send(p.id, { t: 'ev', e: e }); }); }
  to(id, e) { this.send(id, { t: 'ev', e: e }); }
  info() { const h = this.P(this.hostId); return { phase: this.phase, n: this.players.length, max: this.game.max, host: h ? h.name : '' }; }
  destroy() { this.timerClear(); if (this.game.destroy) this.game.destroy(this); }
}
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
module.exports = { Room, shuffle, pick };
