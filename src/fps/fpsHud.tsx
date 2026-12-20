import React, { useEffect, useRef, useState } from "react";
import {
  FPS_CONSUMABLES,
  FPS_POWERUP_DEFS,
  FPS_SHOP_TIERS,
  FPS_WALL_TIERS,
  FPS_WEAPONS,
  FPS_WEAPON_MAP,
  GUN_UPGRADES,
} from "./fpsTypes";
import type {
  FpsGunState,
  FpsLookSettings,
  FpsStrainPerks,
  FpsWeaponId,
  GunUpgradeId,
} from "./fpsTypes";
import { getWallTierDef, gunUpgradeCost, isGunUpgradeLockedByShopTier } from "./fpsEngine";

export interface FpsTowerOption {
  id: string;
  name: string;
  short: string;
  cost: number;
  color: string;
  free?: boolean;
}

export interface FpsPlacedTowerInfo {
  id: number;
  kind: string;
  name: string;
  a: number;
  b: number;
  tgt: string;
  spent: number;
  costA?: number | null;
  costB?: number | null;
  labelA?: string;
  labelB?: string;
  nextA?: { name: string; desc: string; cost: number } | null;
  nextB?: { name: string; desc: string; cost: number } | null;
  canA?: boolean;
  canB?: boolean;
}

export interface FpsSpawnCue {
  idx: number;
  x: number;
  z: number;
  beacon: number;
  spawning: boolean;
}

const BURROW_NAMES = ["West Burrow", "North-West Burrow", "South-West Burrow", "North Burrow", "South Burrow", "Far South Burrow"];

export interface FpsHudProps {
  aimAssistLocked?: boolean;
  spawnCallout?: string;
  spawnCues?: FpsSpawnCue[];
  playerX?: number;
  playerZ?: number;
  playerYaw?: number;
  wave: number;
  waving: boolean;
  cash: number;
  lives: number;
  maxLives: number;
  playerHp: number;
  playerMaxHp: number;
  playerHurtT: number;
  enemies: number;
  strainName: string | null;
  perks: FpsStrainPerks;
  gun: FpsGunState;
  overdriveT: number;
  rapidT: number;
  dmgBoostT: number;
  speedT: number;
  nearShop: boolean;
  wallCount: number;
  reloadingT: number;
  hitMarkerT: number;
  hitCrit: boolean;
  aiming: boolean;
  padConnected: boolean;
  padName: string;
  shopWide: boolean;
  drawJohn?: (c: CanvasRenderingContext2D, w: number, h: number, t: number) => void;
  hintText: string;
  buildActive: boolean;
  buildKind: string | null;
  buildValid: boolean;
  lookedTower: FpsPlacedTowerInfo | null;
  towerOptions: FpsTowerOption[];
  placedTowers: FpsPlacedTowerInfo[];
  lookSettings: FpsLookSettings;
  shopOpen: boolean;
  lookOpen: boolean;
  inspectTower: FpsPlacedTowerInfo | null;
  onSetShopOpen: (open: boolean) => void;
  onSetLookOpen: (open: boolean) => void;
  onSetInspectTowerId: (id: number | null) => void;
  onUpdateLook: (patch: Partial<FpsLookSettings>) => void;
  onResetLook: () => void;
  onBuyGunUpgrade: (id: GunUpgradeId) => void;
  onBuyOrEquipWeapon: (id: FpsWeaponId) => void;
  onCycleWeapon: () => void;
  onUpgradeShopTier: () => void;
  onBuyFertilizer: () => void;
  onBuyMedkit: () => void;
  onBuyOverdrive: () => void;
  onBuyAmmoCurrent: () => void;
  onBuyAmmoAll: () => void;
  onBuyConsumable: (kind: "grenade" | "lure") => void;
  onUpgradeWalls: () => void;
  onReload: () => void;
  onThrowConsumable: (kind: "grenade" | "lure") => void;
  onSelectTowerToPlace: (kind: string | null) => void;
  onConfirmPlace: () => void;
  onUpgradeTower: (id: number, path: 0 | 1) => void;
  onCycleTowerTarget: (id: number) => void;
  onSellTower: (id: number) => void;
  onStartWave: () => void;
  onPause: () => void;
  onTouchMove: (mx: number, my: number) => void;
  onTouchFire: (firing: boolean) => void;
  onTouchJump: () => void;
  onTouchMelee: () => void;
}

const pillBtn: React.CSSProperties = {
  background: "rgba(38,26,16,0.84)",
  color: "#f3e6c8",
  border: "1px solid rgba(243,230,200,0.3)",
  borderRadius: 10,
  padding: "6px 10px",
  fontSize: 12,
  fontWeight: 700,
  cursor: "pointer",
  fontFamily: "Georgia, serif",
  pointerEvents: "auto",
};

const modalBackdrop: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  background: "rgba(18,12,8,0.72)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  zIndex: 40,
  pointerEvents: "auto",
  padding: 12,
};

const modalCard: React.CSSProperties = {
  width: "min(580px, 95vw)",
  maxHeight: "92vh",
  overflowY: "auto",
  background: "#2a1e14",
  color: "#f3e6c8",
  border: "2px solid #c89b44",
  borderRadius: 14,
  padding: 10,
  fontFamily: "Georgia, serif",
  boxShadow: "0 14px 40px rgba(0,0,0,0.65)",
};

export function FpsHud(props: FpsHudProps): React.ReactElement {
  const [shopTab, setShopTab] = useState<"arsenal" | "gun" | "towers" | "supplies">("gun");
  const joyRef = useRef<HTMLDivElement | null>(null);
  const joyTouchId = useRef<number>(-1);
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const handleJoyStart = (e: React.PointerEvent<HTMLDivElement>): void => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    joyTouchId.current = e.pointerId;
    updateJoy(e.clientX, e.clientY);
  };
  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (joyTouchId.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoy(e.clientX, e.clientY);
  };
  const handleJoyEnd = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (joyTouchId.current !== e.pointerId) return;
    e.stopPropagation();
    joyTouchId.current = -1;
    setJoyKnob({ x: 0, y: 0 });
    props.onTouchMove(0, 0);
  };
  const updateJoy = (cx: number, cy: number): void => {
    const el = joyRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const ox = r.left + r.width / 2;
    const oy = r.top + r.height / 2;
    const maxR = r.width * 0.42;
    let dx = cx - ox;
    let dy = cy - oy;
    const d = Math.hypot(dx, dy);
    if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
    setJoyKnob({ x: dx, y: dy });
    props.onTouchMove(dx / maxR, dy / maxR);
  };

  const activeWeapon = FPS_WEAPON_MAP[props.gun.weapon] ?? FPS_WEAPON_MAP.pistol;
  const curMag = props.gun.ammoMag[activeWeapon.id] ?? activeWeapon.magSize;
  const curRes = props.gun.ammoReserve[activeWeapon.id] ?? activeWeapon.maxReserve;
  const wallDef = getWallTierDef(props.gun.wallTier);
  const nextWallTier = FPS_WALL_TIERS.find((t) => t.tier === props.gun.wallTier + 1) ?? null;
  const nextShopTier = FPS_SHOP_TIERS.find((t) => t.tier === props.gun.shopTier + 1) ?? null;
  const supplyDisc = props.gun.shopTier >= 3 ? 0.85 : 1.0;
  const fertCost = Math.round(120 * supplyDisc);
  const medCost = Math.round(90 * supplyDisc);
  const overCost = Math.round(150 * supplyDisc);
  const ammoCurCost = Math.max(10, Math.round(activeWeapon.ammoRefillCost * supplyDisc));
  const ammoNeedCur = curMag < activeWeapon.magSize || curRes < activeWeapon.maxReserve;
  const ammoAllNeed = props.gun.ownedWeapons.some((wid) => {
    const wd = FPS_WEAPON_MAP[wid];
    return wd && ((props.gun.ammoMag[wid] ?? wd.magSize) < wd.magSize || (props.gun.ammoReserve[wid] ?? wd.maxReserve) < wd.maxReserve);
  });
  const ammoAllCost = Math.max(15, Math.round(props.gun.ownedWeapons.reduce((acc, wid) => acc + (FPS_WEAPON_MAP[wid]?.ammoRefillCost ?? 20), 0) * 0.75 * supplyDisc));
  const grenCost = Math.round(FPS_CONSUMABLES.grenade.cost * supplyDisc);
  const lureCost = Math.round(FPS_CONSUMABLES.lure.cost * supplyDisc);
  const hpPct = Math.max(0, Math.min(100, (props.playerHp / Math.max(1, props.playerMaxHp)) * 100));

  const activeBuffs: { label: string; secs: number; color: string }[] = [];
  if (props.overdriveT > 0) activeBuffs.push({ label: "OVERDRIVE", secs: props.overdriveT, color: "#ff9a38" });
  if (props.rapidT > 0) activeBuffs.push({ label: FPS_POWERUP_DEFS.rapid.short, secs: props.rapidT, color: FPS_POWERUP_DEFS.rapid.color });
  if (props.dmgBoostT > 0) activeBuffs.push({ label: FPS_POWERUP_DEFS.damage.short, secs: props.dmgBoostT, color: FPS_POWERUP_DEFS.damage.color });
  if (props.speedT > 0) activeBuffs.push({ label: FPS_POWERUP_DEFS.speed.short, secs: props.speedT, color: FPS_POWERUP_DEFS.speed.color });

  return (
    <div style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: 20, userSelect: "none" }}>
      {props.playerHurtT > 0 && (
        <div
          data-testid="fps-hurt-flash"
          style={{
            position: "fixed",
            inset: 0,
            pointerEvents: "none",
            boxShadow: "inset 0 0 90px 30px rgba(220,28,18," + Math.min(0.75, props.playerHurtT * 2.2).toFixed(2) + ")",
          }}
        />
      )}

      {/* Top HUD Bar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", padding: "8px 10px", gap: 8, flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <div data-testid="fps-hud-stats" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 800, color: "#f3e6c8", background: "rgba(32,22,14,0.84)", padding: "5px 10px", borderRadius: 10, border: "1px solid rgba(243,230,200,0.22)" }}>
            <span>W{props.wave}</span>
            <span style={{ color: "#ff867c" }} title="Plant Lives">🌿 {props.lives}/{props.maxLives}</span>
            <span style={{ color: "#f5d76e" }}>{"$"}{props.cash}</span>
            {props.waving && <span style={{ color: "#9ee870" }}>🐛 {props.enemies}</span>}
          </div>
          <div data-testid="fps-player-hp" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 800, color: "#f3e6c8", background: "rgba(32,22,14,0.84)", padding: "5px 8px", borderRadius: 9, border: "1px solid rgba(243,230,200,0.22)" }}>
            <span style={{ color: hpPct > 35 ? "#6ee880" : "#ff6050" }}>HP {Math.ceil(props.playerHp)}/{props.playerMaxHp}</span>
            <div style={{ width: 54, height: 7, background: "#1b120c", borderRadius: 4, overflow: "hidden" }}>
              <div style={{ width: hpPct + "%", height: "100%", background: hpPct > 35 ? "#52d868" : "#e84030" }} />
            </div>
          </div>
          <button
            type="button"
            data-testid="fps-weapon-pill"
            onClick={props.onCycleWeapon}
            title="Switch gun (C / 1-5 / D-Pad)"
            style={{ ...pillBtn, padding: "5px 9px", fontSize: 11, background: "rgba(44,32,20,0.88)", borderColor: "#d8a848" }}
          >
            🔫 {activeWeapon.short} ({props.gun.ownedWeapons.length})
          </button>
          <button
            type="button"
            data-testid="fps-ammo-pill"
            onClick={props.onReload}
            title="Reload (R / X)"
            style={{
              ...pillBtn,
              padding: "5px 9px",
              fontSize: 11,
              background: props.reloadingT > 0 ? "rgba(120,76,18,0.92)" : curMag === 0 ? "rgba(120,26,18,0.92)" : "rgba(32,24,16,0.88)",
              borderColor: props.reloadingT > 0 ? "#ffd258" : curMag === 0 ? "#ff6850" : "rgba(243,230,200,0.3)",
            }}
          >
            {props.reloadingT > 0 ? "⟳ RELOADING..." : "🔸 " + curMag + " / " + curRes + " (R)"}
          </button>
          {props.strainName && (
            <div style={{ fontSize: 11, fontWeight: 700, color: "#d8f0b8", background: "rgba(34,54,24,0.84)", padding: "5px 8px", borderRadius: 9, border: "1px solid rgba(150,210,100,0.35)" }}>
              🌿 {props.strainName}
            </div>
          )}
          {props.padConnected ? (
            <div data-testid="fps-pad-badge" data-connected="1" style={{ fontSize: 11, fontWeight: 700, color: "#88f098", background: "rgba(24,50,28,0.85)", padding: "5px 8px", borderRadius: 9, border: "1px solid rgba(110,220,120,0.5)" }}>
              🎮 Controller connected
            </div>
          ) : (
            <div data-testid="fps-pad-badge" data-connected="0" style={{ fontSize: 11, fontWeight: 700, color: "#d8c8a8", background: "rgba(40,30,20,0.8)", padding: "5px 8px", borderRadius: 9, border: "1px solid rgba(180,150,100,0.45)" }}>
              🎮 No controller — press a button
            </div>
          )}
          {activeBuffs.map((b) => (
            <div key={b.label} data-testid={"fps-buff-" + b.label.toLowerCase().replace(/[^a-z0-9]/g, "")} style={{ fontSize: 11, fontWeight: 800, color: "#1c1208", background: b.color, padding: "4px 8px", borderRadius: 9 }}>
              ⚡ {b.label} {b.secs.toFixed(0)}s
            </div>
          ))}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {!props.waving && props.strainName && (
            <button type="button" data-testid="fps-start-wave" onClick={props.onStartWave} style={{ ...pillBtn, background: "#4b8a2a", borderColor: "#8ce058", color: "#fff" }}>
              ▶ Start Wave {props.wave}
            </button>
          )}
          <button
            type="button"
            data-testid="fps-shop-btn"
            data-in-shop={props.nearShop ? "1" : "0"}
            onClick={() => props.onSetShopOpen(!props.shopOpen)}
            style={{
              ...pillBtn,
              background: props.nearShop ? "#7c521c" : "rgba(52,38,26,0.78)",
              borderColor: props.nearShop ? "#f0c25a" : "rgba(210,175,115,0.35)",
              opacity: props.nearShop ? 1 : 0.85,
            }}
          >
            {props.nearShop ? "🛒 Shop T" + props.gun.shopTier + " (Y)" : "🏚 Walk into Shop"}
          </button>
          <button type="button" data-testid="fps-look-btn" onClick={() => props.onSetLookOpen(!props.lookOpen)} style={pillBtn}>
            🎮 Look
          </button>
          <button type="button" data-testid="fps-pause-btn" onClick={props.onPause} style={pillBtn}>
            ☰
          </button>
        </div>
      </div>

      {/* Crosshair */}
      {!props.shopOpen && !props.lookOpen && !props.inspectTower && (
        <div data-testid="fps-crosshair" data-locked={props.aimAssistLocked ? "1" : "0"} style={{
          position: "fixed", left: "50%", top: "50%", transform: "translate(-50%,-50%)",
          width: props.aimAssistLocked ? (props.aiming ? 14 : 20) : (props.aiming ? 18 : 26), height: props.aimAssistLocked ? (props.aiming ? 14 : 20) : (props.aiming ? 18 : 26),
          borderRadius: "50%",
          border: "2px solid " + (props.hitMarkerT > 0 ? (props.hitCrit ? "#ffd838" : "#ff6850") : props.aimAssistLocked ? "#ffb347" : "rgba(255,248,220,0.85)"),
          boxShadow: "0 0 6px rgba(0,0,0,0.5)",
          transition: "width 80ms, height 80ms",
        }}>
          <div style={{ position: "absolute", left: "50%", top: "50%", width: 4, height: 4, borderRadius: "50%", background: props.hitMarkerT > 0 ? "#ffd838" : "#fff", transform: "translate(-50%,-50%)" }} />
        </div>
      )}

      {/* Spawn burrow callout */}
      {props.spawnCallout && !props.shopOpen && !props.lookOpen && (
        <div data-testid="fps-spawn-callout" style={{ position: "fixed", left: "50%", top: 118, transform: "translateX(-50%)", background: "rgba(70,22,10,0.88)", color: "#ffd08a", padding: "5px 14px", borderRadius: 10, fontSize: 13, fontWeight: 800, border: "1px solid rgba(255,140,60,0.75)", boxShadow: "0 0 14px rgba(255,110,30,0.45)", whiteSpace: "nowrap" }}>
          ⚠ {props.spawnCallout}
        </div>
      )}

      {/* Screen-edge directional markers toward active/upcoming spawn burrows */}
      {!props.shopOpen && !props.lookOpen && (props.spawnCues ?? []).map((c, ci) => {
        const px = props.playerX ?? 0, pz = props.playerZ ?? 0, yaw = props.playerYaw ?? 0;
        const dx = c.x - px, dz = c.z - pz;
        const targetYaw = Math.atan2(-dx, -dz);
        const rel = Math.atan2(Math.sin(targetYaw - yaw), Math.cos(targetYaw - yaw)); // + = target is to the left? see below
        // Increasing yaw turns the view left, so a positive rel means the burrow is left of the view.
        const ahead = Math.cos(rel);
        const side = -Math.sin(rel); // + = right on screen
        const dist = Math.hypot(dx, dz);
        let leftPct: number, topPct: number, rot: number;
        if (ahead > 0.55) {
          // In front: small marker floating above centre toward the burrow side
          leftPct = 50 + side * 22;
          topPct = 27 + ci * 5;
          rot = Math.atan2(side, -1) * 180 / Math.PI;
        } else {
          // Off to the side / behind: clamp to screen edge
          const ang = Math.atan2(side, Math.max(-1, ahead) * 0.6 - (ahead <= 0 ? 0.4 : 0));
          leftPct = 50 + Math.sin(ang) * 44;
          topPct = 50 - Math.cos(ang) * 38;
          rot = ang * 180 / Math.PI;
        }
        const col = c.spawning ? "#ff5a2a" : "#ffb040";
        return (
          <div key={c.idx} data-testid={"fps-spawn-marker-" + c.idx} style={{ position: "fixed", left: leftPct + "%", top: topPct + "%", transform: "translate(-50%,-50%)", display: "flex", flexDirection: "column", alignItems: "center", opacity: Math.min(1, 0.45 + c.beacon * 0.55), pointerEvents: "none" }}>
            <div style={{ width: 0, height: 0, borderLeft: "9px solid transparent", borderRight: "9px solid transparent", borderBottom: "15px solid " + col, transform: "rotate(" + rot.toFixed(1) + "deg)", filter: "drop-shadow(0 0 5px " + col + ")" }} />
            <div style={{ marginTop: 2, fontSize: 10, fontWeight: 800, color: "#ffe2b8", background: "rgba(40,14,6,0.78)", padding: "1px 6px", borderRadius: 6, whiteSpace: "nowrap" }}>
              {BURROW_NAMES[c.idx]} · {Math.round(dist)}m
            </div>
          </div>
        );
      })}

      {/* Walk-in Cowboy John Shop Prompt */}
      {props.nearShop && !props.shopOpen && !props.lookOpen && (
        <div data-testid="fps-near-shop-prompt" style={{ position: "fixed", left: "50%", top: "60%", transform: "translateX(-50%)", pointerEvents: "auto" }}>
          <button type="button" onClick={() => props.onSetShopOpen(true)} style={{ ...pillBtn, background: "rgba(92,54,18,0.95)", borderColor: "#f0c25a", fontSize: 13, padding: "8px 14px" }}>
            🤠 Cowboy John Shop — Press E / Y to Shop
          </button>
        </div>
      )}

      {/* Between-wave calm prep cue */}
      {!props.waving && props.strainName && !props.shopOpen && !props.lookOpen && !props.nearShop && (
        <div data-testid="fps-prep-banner" style={{ position: "fixed", left: "50%", top: 56, transform: "translateX(-50%)", background: "rgba(26,44,20,0.84)", color: "#d8f0c0", padding: "4px 12px", borderRadius: 9, fontSize: 11, fontWeight: 700, border: "1px solid rgba(140,210,100,0.4)" }}>
          Prep Time — Walk behind the plant to Cowboy John Shop, place walls/towers, or press Start Wave {props.wave}
        </div>
      )}

      {/* Hint / Looked-at tower banner */}
      {(props.hintText || props.lookedTower) && !props.shopOpen && (
        <div style={{ position: "fixed", left: "50%", top: "67%", transform: "translateX(-50%)", display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
          {props.lookedTower && !props.buildActive && (
            <button
              type="button"
              data-testid="fps-inspect-tower"
              onClick={() => props.onSetInspectTowerId(props.lookedTower!.id)}
              style={{ ...pillBtn, background: "rgba(44,32,18,0.92)", borderColor: "#f0c860" }}
            >
              [X / E] Inspect {props.lookedTower.name} ({props.lookedTower.a}/{props.lookedTower.b})
            </button>
          )}
          {props.hintText && (
            <div style={{ background: "rgba(28,18,12,0.88)", color: "#ffe088", padding: "5px 12px", borderRadius: 9, fontSize: 12, fontWeight: 700, border: "1px solid rgba(240,196,90,0.4)" }}>
              {props.hintText}
            </div>
          )}
        </div>
      )}

      {/* Bottom Controls */}
      {!props.shopOpen && !props.lookOpen && !props.inspectTower && (
        <>
          <div
            ref={joyRef}
            data-testid="fps-joystick"
            onPointerDown={handleJoyStart}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyEnd}
            onPointerCancel={handleJoyEnd}
            style={{
              position: "fixed", left: 14, bottom: 56, width: 88, height: 88, borderRadius: "50%",
              background: "rgba(24,18,12,0.45)", border: "2px solid rgba(243,230,200,0.35)",
              pointerEvents: "auto", touchAction: "none",
            }}
          >
            <div style={{
              position: "absolute", left: "50%", top: "50%", width: 36, height: 36, borderRadius: "50%",
              background: "rgba(240,210,140,0.82)",
              transform: "translate(calc(-50% + " + joyKnob.x + "px), calc(-50% + " + joyKnob.y + "px))",
            }} />
          </div>

          <div style={{ position: "fixed", right: 14, bottom: 56, display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-end", pointerEvents: "auto" }}>
            {props.buildActive && (
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  data-testid="fps-place-btn"
                  disabled={!props.buildValid}
                  onClick={props.onConfirmPlace}
                  style={{ ...pillBtn, background: props.buildValid ? "#3f8a28" : "#5a3228", borderColor: props.buildValid ? "#8ce058" : "#c86050", padding: "8px 14px" }}
                >
                  {props.buildValid ? "✓ Place (X)" : "Blocked"}
                </button>
                <button
                  type="button"
                  data-testid="fps-cancel-build"
                  onClick={() => props.onSelectTowerToPlace(null)}
                  style={{ ...pillBtn, padding: "8px 10px" }}
                >
                  ✕
                </button>
              </div>
            )}
            <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
              <button
                type="button"
                data-testid="fps-throw-grenade"
                onClick={() => props.onThrowConsumable("grenade")}
                title="Throw Neem Frag Grenade (G / LB)"
                style={{ ...pillBtn, padding: "6px 9px", fontSize: 11, background: props.gun.grenades > 0 ? "rgba(116,56,18,0.92)" : "rgba(38,28,20,0.68)", borderColor: props.gun.grenades > 0 ? "#ff9838" : "rgba(243,230,200,0.22)" }}
              >
                💣 Frag ×{props.gun.grenades} (G)
              </button>
              <button
                type="button"
                data-testid="fps-throw-lure"
                onClick={() => props.onThrowConsumable("lure")}
                title="Throw Sweet Bud Lure Monkey Bomb (Q / RB)"
                style={{ ...pillBtn, padding: "6px 9px", fontSize: 11, background: props.gun.lures > 0 ? "rgba(42,96,34,0.92)" : "rgba(38,28,20,0.68)", borderColor: props.gun.lures > 0 ? "#8cf058" : "rgba(243,230,200,0.22)" }}
              >
                🌿 Lure ×{props.gun.lures} (Q)
              </button>
              <button
                type="button"
                data-testid="fps-reload-btn"
                onClick={props.onReload}
                style={{ ...pillBtn, padding: "6px 9px", fontSize: 11, background: "rgba(54,42,26,0.88)", borderColor: "#e8c468" }}
              >
                RELOAD (R)
              </button>
              <button
                type="button"
                data-testid="fps-jump-btn"
                onClick={props.onTouchJump}
                style={{ ...pillBtn, padding: "8px 10px", background: "rgba(38,56,74,0.88)", borderColor: "#8ec8f0" }}
              >
                JUMP
              </button>
              <button
                type="button"
                data-testid="fps-melee-btn"
                onClick={props.onTouchMelee}
                style={{ ...pillBtn, padding: "8px 10px", background: "rgba(88,48,22,0.9)", borderColor: "#f0b050" }}
              >
                BASH (F)
              </button>
              <button
                type="button"
                data-testid="fps-fire-btn"
                onPointerDown={(e) => { e.stopPropagation(); props.onTouchFire(true); }}
                onPointerUp={(e) => { e.stopPropagation(); props.onTouchFire(false); }}
                onPointerCancel={() => props.onTouchFire(false)}
                onPointerLeave={() => props.onTouchFire(false)}
                style={{
                  width: 68, height: 68, borderRadius: "50%",
                  background: "radial-gradient(circle, #e84e30 0%, #9c2414 100%)",
                  border: "3px solid #f7d588", color: "#fff", fontWeight: 900, fontSize: 13,
                  fontFamily: "Georgia, serif", cursor: "pointer", touchAction: "none",
                }}
              >
                FIRE
              </button>
            </div>
          </div>

          {/* Bottom Tower + Wall Build Bar */}
          <div style={{
            position: "fixed", left: 10, right: 10, bottom: 8,
            display: "flex", gap: 5, overflowX: "auto", padding: "4px 6px",
            background: "rgba(26,18,12,0.84)", borderRadius: 10, border: "1px solid rgba(243,230,200,0.22)",
            pointerEvents: "auto",
          }}>
            <button
              type="button"
              data-testid="fps-tower-wall"
              onClick={() => props.onSelectTowerToPlace(props.buildActive && props.buildKind === "wall" ? null : "wall")}
              style={{
                flex: "0 0 auto",
                background: props.buildActive && props.buildKind === "wall" ? "#6b4a1c" : "rgba(48,36,24,0.8)",
                color: props.cash >= wallDef.cost ? "#f3e6c8" : "#8c7a62",
                border: "1px solid " + (props.buildActive && props.buildKind === "wall" ? "#ffd258" : "rgba(243,230,200,0.25)"),
                borderRadius: 8, padding: "4px 8px", fontSize: 11, fontWeight: 700, cursor: "pointer",
                display: "flex", alignItems: "center", gap: 4,
              }}
            >
              <span>🧱 Wall Lv{wallDef.tier} · {"$"}{wallDef.cost}</span>
            </button>
            {props.towerOptions.map((tw) => {
              const sel = props.buildActive && props.buildKind === tw.id;
              const afford = tw.free || props.cash >= tw.cost;
              return (
                <button
                  key={tw.id}
                  type="button"
                  data-testid={"fps-tower-" + tw.id}
                  onClick={() => props.onSelectTowerToPlace(sel ? null : tw.id)}
                  style={{
                    flex: "0 0 auto",
                    background: sel ? "#6b4a1c" : "rgba(48,36,24,0.8)",
                    color: afford ? "#f3e6c8" : "#8c7a62",
                    border: "1px solid " + (sel ? "#ffd258" : "rgba(243,230,200,0.2)"),
                    borderRadius: 8, padding: "4px 8px", fontSize: 11, fontWeight: 700, cursor: "pointer",
                    display: "flex", alignItems: "center", gap: 5,
                  }}
                >
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: tw.color }} />
                  <span>{tw.short}</span>
                  <span style={{ opacity: 0.85 }}>{tw.free ? "FREE" : "$" + tw.cost}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Cowboy John Shop Modal */}
      {props.shopOpen && (
        <div style={modalBackdrop} data-testid="fps-shop">
          <div style={modalCard}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                {props.drawJohn && <ShopJohnPortrait draw={props.drawJohn} />}
                <div>
                  <h3 style={{ margin: 0, fontSize: 17 }}>🤠 Cowboy John Shop · Tier {props.gun.shopTier} — {"$"}{props.cash}</h3>
                  {props.drawJohn && <div data-testid="fps-shop-john-line" style={{ fontSize: 11, fontStyle: "italic", color: "#e8d6b0", lineHeight: 1.25 }}>Behind the counter: "Step right up, farmhand — guns, walls, towers and supplies!"</div>}
                </div>
              </div>
              <button type="button" data-testid="fps-shop-close" onClick={() => props.onSetShopOpen(false)} style={pillBtn}>Close (B)</button>
            </div>

            <div style={{ background: "#38281a", border: "1px solid #c89b44", borderRadius: 10, padding: "5px 8px", marginBottom: 6, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div style={{ fontSize: 11 }}>
                <div style={{ fontWeight: 800, color: "#ffd878" }}>
                  {nextShopTier ? "Upgrade to " + nextShopTier.name : "★ Master Armory Unlocked (Max Tier)"}
                </div>
                <div style={{ opacity: 0.85 }}>{nextShopTier ? nextShopTier.summary : "All guns, max gun upgrades, Iron-Clad walls & 15% supply discount active."}</div>
              </div>
              {nextShopTier && (
                <button
                  type="button"
                  data-testid="buy-shop-tier"
                  disabled={props.cash < nextShopTier.cost}
                  onClick={props.onUpgradeShopTier}
                  style={{ ...pillBtn, background: props.cash >= nextShopTier.cost ? "#3f8a28" : "#44362a", borderColor: props.cash >= nextShopTier.cost ? "#8ce058" : "#665" }}
                >
                  Unlock {"$"}{nextShopTier.cost}
                </button>
              )}
            </div>

            <div style={{ display: "flex", gap: 5, marginBottom: 10, flexWrap: "wrap" }}>
              <button type="button" data-testid="shop-tab-arsenal" onClick={() => setShopTab("arsenal")} style={{ ...pillBtn, flex: 1, background: shopTab === "arsenal" ? "#7c521c" : undefined }}>🔫 Guns ({props.gun.ownedWeapons.length}/5)</button>
              <button type="button" data-testid="shop-tab-gun" onClick={() => setShopTab("gun")} style={{ ...pillBtn, flex: 1, background: shopTab === "gun" ? "#7c521c" : undefined }}>⚙ Upgrades</button>
              <button type="button" data-testid="shop-tab-towers" onClick={() => setShopTab("towers")} style={{ ...pillBtn, flex: 1, background: shopTab === "towers" ? "#7c521c" : undefined }}>🏰 Towers & Walls</button>
              <button type="button" data-testid="shop-tab-supplies" onClick={() => setShopTab("supplies")} style={{ ...pillBtn, flex: 1, background: shopTab === "supplies" ? "#7c521c" : undefined }}>🧪 Supplies</button>
            </div>

            {shopTab === "arsenal" && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
                {FPS_WEAPONS.map((w) => {
                  const owned = props.gun.ownedWeapons.includes(w.id);
                  const equipped = props.gun.weapon === w.id;
                  const locked = w.shopTier > props.gun.shopTier;
                  const afford = props.cash >= w.cost;
                  return (
                    <div key={w.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, background: equipped ? "#46321b" : "#35261a", padding: "8px 10px", borderRadius: 10, border: "1px solid " + (equipped ? "#ffd258" : "rgba(243,230,200,0.18)") }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: 13 }}>
                          {w.name} <span style={{ color: "#e8c468", fontWeight: 600, fontSize: 11 }}>· {w.baseDmg}x{w.pellets} dmg · {w.baseRof}/s · Bash {w.meleeDmg}</span>
                        </div>
                        <div style={{ fontSize: 11, opacity: 0.82 }}>{w.desc}</div>
                      </div>
                      <button
                        type="button"
                        data-testid={"buy-weapon-" + w.id}
                        disabled={equipped || locked || (!owned && !afford)}
                        onClick={() => props.onBuyOrEquipWeapon(w.id)}
                        style={{ ...pillBtn, background: equipped ? "#3a5c28" : owned ? "#7c521c" : (!locked && afford) ? "#3f8a28" : "#44362a", minWidth: 88 }}
                      >
                        {equipped ? "Equipped" : owned ? "Equip" : locked ? "Tier " + w.shopTier : "$" + w.cost}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {shopTab === "gun" && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
                {GUN_UPGRADES.map((u) => {
                  const lv = props.gun[u.id];
                  const cost = gunUpgradeCost(props.gun, u.id);
                  const tierLocked = cost !== null && isGunUpgradeLockedByShopTier(props.gun, u.id);
                  const afford = cost !== null && !tierLocked && props.cash >= cost;
                  return (
                    <div key={u.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, background: "#35261a", padding: "5px 8px", borderRadius: 8, border: "1px solid rgba(243,230,200,0.18)" }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: 13 }}>{u.name} <span style={{ color: "#e8c468" }}>Lv {lv}/{u.costs.length}</span></div>
                        <div style={{ fontSize: 11, opacity: 0.82 }}>{u.desc}</div>
                        <div style={{ fontSize: 11, color: "#9ee870", marginTop: 2 }}>Now: {u.statAt(lv)}{cost !== null ? " → " + u.statAt(lv + 1) : " (MAX)"}</div>
                      </div>
                      <button
                        type="button"
                        data-testid={"buy-gun-" + u.id}
                        disabled={cost === null || tierLocked || !afford}
                        onClick={() => props.onBuyGunUpgrade(u.id)}
                        style={{ ...pillBtn, background: afford ? "#3f8a28" : "#44362a", borderColor: afford ? "#8ce058" : "#665", minWidth: 82 }}
                      >
                        {cost === null ? "MAX" : tierLocked ? "Need T" + (props.gun.shopTier + 1) : "$" + cost}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {shopTab === "towers" && (
              <div style={{ display: "grid", gap: 5 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, background: "#3c2b1a", padding: "8px 10px", borderRadius: 10, border: "1px solid #c89b44", flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <div style={{ fontWeight: 800, fontSize: 13 }}>🧱 Lv {props.gun.wallTier} · {wallDef.name} ({wallDef.hp} HP) · {props.wallCount} placed</div>
                    <div style={{ fontSize: 11, opacity: 0.85 }}>{wallDef.desc}</div>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      data-testid="fps-equip-wall"
                      onClick={() => { props.onSelectTowerToPlace("wall"); props.onSetShopOpen(false); }}
                      style={{ ...pillBtn, background: props.cash >= wallDef.cost ? "#3f8a28" : "#44362a" }}
                    >
                      Build {"$"}{wallDef.cost}
                    </button>
                    {nextWallTier && (
                      <button
                        type="button"
                        data-testid="buy-wall-upgrade"
                        disabled={props.cash < nextWallTier.upgradeCost}
                        onClick={props.onUpgradeWalls}
                        style={{ ...pillBtn, background: props.cash >= nextWallTier.upgradeCost ? "#7c521c" : "#44362a", borderColor: props.cash >= nextWallTier.upgradeCost ? "#f0c25a" : "#665" }}
                      >
                        Upgrade ALL → Lv {nextWallTier.tier} ({"$"}{nextWallTier.upgradeCost})
                      </button>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: 12, opacity: 0.85 }}>Place a new tower in 3D:</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {props.towerOptions.map((tw) => (
                    <button
                      key={tw.id}
                      type="button"
                      data-testid={"fps-equip-" + tw.id}
                      onClick={() => { props.onSelectTowerToPlace(tw.id); props.onSetShopOpen(false); }}
                      style={{ ...pillBtn, background: "#3a2a1c" }}
                    >
                      {tw.short} ({tw.free ? "FREE" : "$" + tw.cost})
                    </button>
                  ))}
                </div>
                {props.placedTowers.length > 0 && (
                  <>
                    <div style={{ fontSize: 12, opacity: 0.85, marginTop: 4 }}>Placed towers ({props.placedTowers.length}):</div>
                    {props.placedTowers.map((pt) => (
                      <div key={pt.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#35261a", padding: "6px 10px", borderRadius: 8 }}>
                        <span style={{ fontSize: 12, fontWeight: 700 }}>{pt.name} ({pt.a}/{pt.b})</span>
                        <button type="button" data-testid={"fps-open-placed-" + pt.id} onClick={() => { props.onSetShopOpen(false); props.onSetInspectTowerId(pt.id); }} style={pillBtn}>Upgrade</button>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}

            {shopTab === "supplies" && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, background: "#35261a", padding: "6px 8px", borderRadius: 8 }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 12 }}>🔸 Refill {activeWeapon.short}</div>
                    <div style={{ fontSize: 10, opacity: 0.82 }}>Full mag & reserve ({curMag}/{curRes})</div>
                  </div>
                  <button type="button" data-testid="buy-ammo-current" disabled={!ammoNeedCur || props.cash < ammoCurCost} onClick={props.onBuyAmmoCurrent} style={{ ...pillBtn, background: ammoNeedCur && props.cash >= ammoCurCost ? "#3f8a28" : "#44362a" }}>{ammoNeedCur ? "$" + ammoCurCost : "FULL"}</button>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, background: "#35261a", padding: "6px 8px", borderRadius: 8 }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 12 }}>📦 Refill All Guns</div>
                    <div style={{ fontSize: 10, opacity: 0.82 }}>Top off every owned gun (25% bulk deal)</div>
                  </div>
                  <button type="button" data-testid="buy-ammo-all" disabled={!ammoAllNeed || props.cash < ammoAllCost} onClick={props.onBuyAmmoAll} style={{ ...pillBtn, background: ammoAllNeed && props.cash >= ammoAllCost ? "#3f8a28" : "#44362a" }}>{ammoAllNeed ? "$" + ammoAllCost : "FULL"}</button>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, background: "#35261a", padding: "6px 8px", borderRadius: 8 }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 12 }}>💣 Neem Frag ({props.gun.grenades}/{FPS_CONSUMABLES.grenade.maxCarry})</div>
                    <div style={{ fontSize: 10, opacity: 0.82 }}>Throwable AoE pest grenade (G / LB)</div>
                  </div>
                  <button type="button" data-testid="buy-grenade" disabled={props.gun.grenades >= FPS_CONSUMABLES.grenade.maxCarry || props.cash < grenCost} onClick={() => props.onBuyConsumable("grenade")} style={{ ...pillBtn, background: props.gun.grenades < FPS_CONSUMABLES.grenade.maxCarry && props.cash >= grenCost ? "#3f8a28" : "#44362a" }}>{"$"}{grenCost}</button>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, background: "#35261a", padding: "6px 8px", borderRadius: 8 }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 12 }}>🌿 Sweet Bud Lure ({props.gun.lures}/{FPS_CONSUMABLES.lure.maxCarry})</div>
                    <div style={{ fontSize: 10, opacity: 0.82 }}>Attracts pests 4.5s then explodes! (Q / RB)</div>
                  </div>
                  <button type="button" data-testid="buy-lure" disabled={props.gun.lures >= FPS_CONSUMABLES.lure.maxCarry || props.cash < lureCost} onClick={() => props.onBuyConsumable("lure")} style={{ ...pillBtn, background: props.gun.lures < FPS_CONSUMABLES.lure.maxCarry && props.cash >= lureCost ? "#3f8a28" : "#44362a" }}>{"$"}{lureCost}</button>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, background: "#35261a", padding: "6px 8px", borderRadius: 8 }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 12 }}>🌱 Organic Fertilizer</div>
                    <div style={{ fontSize: 10, opacity: 0.82 }}>Restores +15 hemp plant lives.</div>
                  </div>
                  <button type="button" data-testid="buy-fertilizer" disabled={props.cash < fertCost || props.lives >= props.maxLives} onClick={props.onBuyFertilizer} style={{ ...pillBtn, background: props.cash >= fertCost && props.lives < props.maxLives ? "#3f8a28" : "#44362a" }}>{"$"}{fertCost}</button>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, background: "#35261a", padding: "6px 8px", borderRadius: 8 }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 12 }}>🩹 Ranch Medkit</div>
                    <div style={{ fontSize: 10, opacity: 0.82 }}>Restores +50 player HP.</div>
                  </div>
                  <button type="button" data-testid="buy-medkit" disabled={props.cash < medCost || props.playerHp >= props.playerMaxHp} onClick={props.onBuyMedkit} style={{ ...pillBtn, background: props.cash >= medCost && props.playerHp < props.playerMaxHp ? "#3f8a28" : "#44362a" }}>{"$"}{medCost}</button>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, background: "#35261a", padding: "6px 8px", borderRadius: 8, gridColumn: "1 / -1" }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 12 }}>⚡ Gun Overdrive</div>
                    <div style={{ fontSize: 10, opacity: 0.82 }}>+65% fire rate & +50% gun damage for 15 seconds.</div>
                  </div>
                  <button type="button" data-testid="buy-overdrive" disabled={props.cash < overCost} onClick={props.onBuyOverdrive} style={{ ...pillBtn, background: props.cash >= overCost ? "#7c521c" : "#44362a" }}>{"$"}{overCost}</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tower Inspect Modal */}
      {props.inspectTower && (
        <div style={modalBackdrop} data-testid="fps-tower-modal">
          <div style={{ ...modalCard, width: "min(440px, 92vw)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>🏰 {props.inspectTower.name} ({props.inspectTower.a}/{props.inspectTower.b})</h3>
              <button type="button" data-testid="fps-tower-close" onClick={() => props.onSetInspectTowerId(null)} style={pillBtn}>Close</button>
            </div>
            <div style={{ display: "grid", gap: 5 }}>
              <button
                type="button"
                data-testid="fps-upg-a"
                disabled={(props.inspectTower.costA ?? props.inspectTower.nextA?.cost ?? null) === null || props.cash < (props.inspectTower.costA ?? props.inspectTower.nextA?.cost ?? 999999)}
                onClick={() => props.onUpgradeTower(props.inspectTower!.id, 0)}
                style={{ ...pillBtn, textAlign: "left", padding: "8px 10px", background: (props.inspectTower.costA ?? props.inspectTower.nextA?.cost ?? null) !== null && props.cash >= (props.inspectTower.costA ?? props.inspectTower.nextA?.cost ?? 999999) ? "#3f8a28" : "#3b2c1e" }}
              >
                Path A: {(props.inspectTower.labelA ?? props.inspectTower.nextA?.name ?? 'Max')} — {(props.inspectTower.costA ?? props.inspectTower.nextA?.cost ?? null) === null ? "MAX" : "$" + (props.inspectTower.costA ?? props.inspectTower.nextA?.cost ?? null)}
              </button>
              <button
                type="button"
                data-testid="fps-upg-b"
                disabled={(props.inspectTower.costB ?? props.inspectTower.nextB?.cost ?? null) === null || props.cash < (props.inspectTower.costB ?? props.inspectTower.nextB?.cost ?? 999999)}
                onClick={() => props.onUpgradeTower(props.inspectTower!.id, 1)}
                style={{ ...pillBtn, textAlign: "left", padding: "8px 10px", background: (props.inspectTower.costB ?? props.inspectTower.nextB?.cost ?? null) !== null && props.cash >= (props.inspectTower.costB ?? props.inspectTower.nextB?.cost ?? 999999) ? "#3f8a28" : "#3b2c1e" }}
              >
                Path B: {(props.inspectTower.labelB ?? props.inspectTower.nextB?.name ?? 'Max')} — {(props.inspectTower.costB ?? props.inspectTower.nextB?.cost ?? null) === null ? "MAX" : "$" + (props.inspectTower.costB ?? props.inspectTower.nextB?.cost ?? null)}
              </button>
              <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                <button type="button" data-testid="fps-tgt-tower" onClick={() => props.onCycleTowerTarget(props.inspectTower!.id)} style={{ ...pillBtn, flex: 1 }}>Target: {props.inspectTower.tgt}</button>
                <button type="button" data-testid="fps-sell-tower" onClick={() => { props.onSellTower(props.inspectTower!.id); props.onSetInspectTowerId(null); }} style={{ ...pillBtn, flex: 1, background: "#7c261c", borderColor: "#e87060" }}>Sell (+{"$"}{props.inspectTower.spent})</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Look Settings & Controls Modal */}
      {props.lookOpen && (
        <div style={modalBackdrop} data-testid="fps-look-modal">
          <div style={{ ...modalCard, width: "min(450px, 94vw)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>🎮 Look Settings & Controls</h3>
              <button type="button" data-testid="fps-look-close" onClick={() => props.onSetLookOpen(false)} style={pillBtn}>Done</button>
            </div>
            <div style={{ display: "grid", gap: 10, fontSize: 12 }}>
              <label style={{ display: "grid", gap: 4 }}>
                <span>Horizontal Sensitivity: <b>{props.lookSettings.sensX.toFixed(2)}</b></span>
                <input data-testid="look-sens-x" type="range" min={0.3} max={3.0} step={0.05} value={props.lookSettings.sensX} onChange={(e) => props.onUpdateLook({ sensX: parseFloat(e.target.value) })} />
              </label>
              <label style={{ display: "grid", gap: 4 }}>
                <span>Vertical Sensitivity: <b>{props.lookSettings.sensY.toFixed(2)}</b></span>
                <input data-testid="look-sens-y" type="range" min={0.3} max={3.0} step={0.05} value={props.lookSettings.sensY} onChange={(e) => props.onUpdateLook({ sensY: parseFloat(e.target.value) })} />
              </label>
              <label style={{ display: "grid", gap: 4 }}>
                <span>Look Smoothing: <b>{Math.round(props.lookSettings.smoothing * 100)}%</b></span>
                <input data-testid="look-smooth" type="range" min={0} max={0.75} step={0.05} value={props.lookSettings.smoothing} onChange={(e) => props.onUpdateLook({ smoothing: parseFloat(e.target.value) })} />
              </label>
              <label style={{ display: "grid", gap: 4 }}>
                <span>Right-Stick Deadzone: <b>{props.lookSettings.deadzone.toFixed(2)}</b></span>
                <input data-testid="look-deadzone" type="range" min={0.05} max={0.35} step={0.01} value={props.lookSettings.deadzone} onChange={(e) => props.onUpdateLook({ deadzone: parseFloat(e.target.value) })} />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input data-testid="look-aim-assist" type="checkbox" checked={props.lookSettings.aimAssist} onChange={(e) => props.onUpdateLook({ aimAssist: e.target.checked })} />
                <span>Aim Assist (smoothly singles in on one nearby bug)</span>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input data-testid="look-invert-y" type="checkbox" checked={props.lookSettings.invertY} onChange={(e) => props.onUpdateLook({ invertY: e.target.checked })} />
                <span>Invert Vertical Look (Y-Axis)</span>
              </label>
              <div style={{ fontSize: 11, opacity: 0.85, background: "#35261a", padding: 8, borderRadius: 8, lineHeight: 1.45 }}>
                <div><b>Xbox:</b> LS Move · RS Look · RT Shoot · LT Aim · A Jump · R3/B Bash · D-Pad L/R Switch Gun · LB/RB Select Tower/Wall · X Place/Inspect · Y Shop · View Start Wave · Start Pause</div>
                <div style={{ marginTop: 4 }}><b>Keyboard:</b> WASD Move · Mouse/Arrows Look · Click Shoot · Shift/R-Click Aim · Space Jump · F/V Bash · 1–5/Q Switch Gun · E Shop/Inspect · G Start Wave</div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" data-testid="look-reset" onClick={props.onResetLook} style={{ ...pillBtn, flex: 1 }}>Reset Defaults</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ShopJohnPortrait({ draw }: { draw: (c: CanvasRenderingContext2D, w: number, h: number, t: number) => void }): React.ReactElement {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const tick = (): void => {
      const cv = ref.current;
      if (cv) {
        const ctx = cv.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, cv.width, cv.height);
          draw(ctx, cv.width, cv.height, (performance.now() - t0) / 1000);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [draw]);
  return (
    <canvas
      ref={ref}
      width={68}
      height={68}
      data-testid="fps-shop-john"
      style={{ width: 54, height: 54, borderRadius: 10, border: "2px solid #c89b44", background: "#1d140c", flex: "0 0 auto" }}
    />
  );
}
