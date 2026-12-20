import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { useRef, useState } from "react";
import { GUN_UPGRADES } from "./fpsTypes";
import type { FpsGunState, FpsLookSettings, FpsStrainPerks, GunUpgradeId } from "./fpsTypes";
import { gunUpgradeCost } from "./fpsEngine";

export interface FpsTowerOption {
  id: string;
  name: string;
  short: string;
  cost: number;
  role: string;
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
  nextA: { name: string; desc: string; cost: number } | null;
  nextB: { name: string; desc: string; cost: number } | null;
  canA: boolean;
  canB: boolean;
}

export interface FpsHudProps {
  wave: number;
  waving: boolean;
  cash: number;
  lives: number;
  maxLives: number;
  enemies: number;
  strainName: string | null;
  perks: FpsStrainPerks;
  gun: FpsGunState;
  overdriveT: number;
  hitMarkerT: number;
  hitCrit: boolean;
  aiming: boolean;
  padConnected: boolean;
  padName?: string;
  /** Draws Cowboy John's existing portrait (passed in so the shop matches his in-game look). */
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
  /** Landscape phones/tablets: show gun upgrades in two columns so they fit with Cowboy John. */
  shopWide?: boolean;
  lookOpen: boolean;
  inspectTower: FpsPlacedTowerInfo | null;
  onSetShopOpen: (open: boolean) => void;
  onSetLookOpen: (open: boolean) => void;
  onSetInspectTowerId: (id: number | null) => void;
  onUpdateLook: (patch: Partial<FpsLookSettings>) => void;
  onResetLook: () => void;
  onBuyGunUpgrade: (id: GunUpgradeId) => void;
  onBuyFertilizer: () => void;
  onBuyOverdrive: () => void;
  onSelectTowerToPlace: (kind: string | null) => void;
  onConfirmPlace: () => void;
  onUpgradeTower: (towerId: number, path: 0 | 1) => void;
  onCycleTowerTarget: (towerId: number) => void;
  onSellTower: (towerId: number) => void;
  onStartWave: () => void;
  onPause: () => void;
  onTouchMove: (mx: number, my: number) => void;
  onTouchFire: (firing: boolean) => void;
}

const pillBtn: CSSProperties = {
  borderRadius: 10,
  border: "1px solid rgba(243,230,200,0.35)",
  background: "rgba(32,22,14,0.82)",
  color: "#f3e6c8",
  padding: "6px 10px",
  fontSize: 12,
  fontWeight: 700,
  cursor: "pointer",
  fontFamily: "inherit",
  touchAction: "manipulation",
};

const modalBackdrop: CSSProperties = {
  position: "absolute",
  inset: 0,
  zIndex: 25,
  background: "rgba(18,12,8,0.78)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 12,
  pointerEvents: "auto",
};

const modalCard: CSSProperties = {
  width: "min(480px, 100%)",
  maxHeight: "90%",
  overflowY: "auto",
  background: "#261b12",
  border: "1px solid #c89a48",
  borderRadius: 14,
  padding: 14,
  color: "#f3e6c8",
  boxShadow: "0 12px 32px rgba(0,0,0,0.6)",
};

export function FpsHud(props: FpsHudProps) {
  const [shopTab, setShopTab] = useState<"gun" | "towers" | "supplies">("gun");
  const joyOrigin = useRef<{ x: number; y: number; id: number } | null>(null);
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const onJoyDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    joyOrigin.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, id: e.pointerId };
  };
  const onJoyMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!joyOrigin.current || joyOrigin.current.id !== e.pointerId) return;
    e.stopPropagation();
    const maxR = 36;
    const dx = e.clientX - joyOrigin.current.x;
    const dy = e.clientY - joyOrigin.current.y;
    const d = Math.hypot(dx, dy);
    const k = d > maxR ? maxR / d : 1;
    const kx = dx * k, ky = dy * k;
    setJoyKnob({ x: kx, y: ky });
    props.onTouchMove(kx / maxR, ky / maxR);
  };
  const onJoyUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!joyOrigin.current || joyOrigin.current.id !== e.pointerId) return;
    e.stopPropagation();
    joyOrigin.current = null;
    setJoyKnob({ x: 0, y: 0 });
    props.onTouchMove(0, 0);
  };

  const anyModal = props.shopOpen || props.lookOpen || !!props.inspectTower;
  const ringBorder = "2px solid " + (props.buildActive ? (props.buildValid ? "#52e068" : "#ff5a4a") : props.hitMarkerT > 0 ? (props.hitCrit ? "#ffd840" : "#ff7858") : "rgba(255,248,225,0.88)");
  const knobTx = "translate(calc(-50% + " + joyKnob.x + "px), calc(-50% + " + joyKnob.y + "px))";

  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", display: "flex", flexDirection: "column", justifyContent: "space-between", zIndex: 10 }}>
      {/* TOP BAR */}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, padding: "8px 10px", background: "linear-gradient(180deg, rgba(20,14,9,0.82), rgba(20,14,9,0.0))", pointerEvents: "auto" }}>
        <div data-testid="fps-hud-stats" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 800, color: "#f3e6c8", background: "rgba(32,22,14,0.8)", padding: "5px 10px", borderRadius: 10, border: "1px solid rgba(243,230,200,0.22)" }}>
          <span>W{props.wave}</span>
          <span style={{ color: "#ff8878" }}>♥ {props.lives}/{props.maxLives}</span>
          <span style={{ color: "#ffd866" }}>{"$"}{props.cash}</span>
          {props.waving && <span style={{ color: "#a8e078" }}>🐛 {props.enemies}</span>}
        </div>
        {props.strainName && (
          <div title={props.perks.summary} style={{ fontSize: 11, fontWeight: 700, color: "#e8d29a", background: "rgba(44,32,18,0.8)", padding: "5px 8px", borderRadius: 9, border: "1px solid rgba(200,154,72,0.45)" }}>
            🌿 {props.strainName}{props.overdriveT > 0 ? " · ⚡" + Math.ceil(props.overdriveT) + "s" : ""}
          </div>
        )}
        {props.padConnected ? (
          <div data-testid="fps-pad-badge" data-connected="1" style={{ fontSize: 11, fontWeight: 700, color: "#88f098", background: "rgba(24,50,28,0.85)", padding: "5px 8px", borderRadius: 9, border: "1px solid rgba(110,220,120,0.5)" }}>
            🎮 Controller connected
          </div>
        ) : (
          <div data-testid="fps-pad-badge" data-connected="0" style={{ fontSize: 11, fontWeight: 700, color: "#d8c8a8", background: "rgba(40,30,20,0.8)", padding: "5px 8px", borderRadius: 9, border: "1px solid rgba(180,150,100,0.45)" }}>
            🎮 No controller — press a button on it
          </div>
        )}
        <div style={{ flex: 1 }} />
        {!props.waving && (
          <button type="button" data-testid="fps-start-wave" onClick={props.onStartWave} style={{ ...pillBtn, background: "#4b8a2a", borderColor: "#8ce058", color: "#fff" }}>
            ▶ Start Wave {props.wave}
          </button>
        )}
        <button type="button" data-testid="fps-shop-btn" onClick={() => props.onSetShopOpen(!props.shopOpen)} style={{ ...pillBtn, background: "#7c521c", borderColor: "#e0b050" }}>
          🛒 Shop (Y)
        </button>
        <button type="button" data-testid="fps-look-btn" onClick={() => props.onSetLookOpen(!props.lookOpen)} style={pillBtn}>
          🎮 Look
        </button>
        <button type="button" data-testid="fps-pause-btn" onClick={props.onPause} style={pillBtn}>
          ☰
        </button>
      </div>

      {/* CENTER CROSSHAIR & PROMPTS */}
      {!anyModal && (
        <div style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%,-50%)", pointerEvents: "none", display: "flex", flexDirection: "column", alignItems: "center" }}>
          <div data-testid="fps-crosshair" style={{
            width: props.aiming ? 16 : 22,
            height: props.aiming ? 16 : 22,
            borderRadius: "50%",
            border: ringBorder,
            boxShadow: "0 0 6px rgba(0,0,0,0.65)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}>
            <div style={{ width: 4, height: 4, borderRadius: "50%", background: props.hitMarkerT > 0 ? "#ffd840" : "#fff" }} />
          </div>
          {props.hintText && (
            <div style={{ marginTop: 10, background: "rgba(24,16,10,0.85)", color: "#ffe08a", fontSize: 12, fontWeight: 700, padding: "4px 10px", borderRadius: 8 }}>
              {props.hintText}
            </div>
          )}
          {props.lookedTower && !props.buildActive && (
            <button
              type="button"
              data-testid="fps-inspect-tower"
              onClick={() => props.onSetInspectTowerId(props.lookedTower!.id)}
              style={{ ...pillBtn, marginTop: 12, pointerEvents: "auto", background: "rgba(42,30,16,0.92)", borderColor: "#ffe066" }}
            >
              [E / X] Upgrade {props.lookedTower.name} ({props.lookedTower.a}/{props.lookedTower.b})
            </button>
          )}
        </div>
      )}

      {/* BOTTOM CONTROLS: TOUCH JOYSTICK + QUICK TOWERS + FIRE BUTTON */}
      {!anyModal && (
        <div style={{ padding: "8px 10px 10px", display: "flex", flexDirection: "column", gap: 6, background: "linear-gradient(0deg, rgba(20,14,9,0.86), rgba(20,14,9,0.0))" }}>
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 10 }}>
            <div
              data-testid="fps-joystick"
              onPointerDown={onJoyDown}
              onPointerMove={onJoyMove}
              onPointerUp={onJoyUp}
              onPointerCancel={onJoyUp}
              style={{
                width: 88, height: 88, borderRadius: "50%",
                background: "rgba(32,22,14,0.55)", border: "2px solid rgba(243,230,200,0.38)",
                position: "relative", pointerEvents: "auto", touchAction: "none", flex: "0 0 auto",
              }}
            >
              <div style={{
                width: 34, height: 34, borderRadius: "50%",
                background: "rgba(232,196,120,0.85)", border: "2px solid #fff",
                position: "absolute", left: "50%", top: "50%",
                transform: knobTx,
              }} />
            </div>

            {props.buildActive && (
              <div style={{ display: "flex", gap: 8, pointerEvents: "auto", marginBottom: 8 }}>
                <button
                  type="button"
                  data-testid="fps-place-btn"
                  disabled={!props.buildValid}
                  onClick={props.onConfirmPlace}
                  style={{ ...pillBtn, padding: "10px 16px", fontSize: 13, background: props.buildValid ? "#3f8a28" : "#554438", borderColor: props.buildValid ? "#88f068" : "#776658" }}
                >
                  Place Tower (X/RT)
                </button>
                <button
                  type="button"
                  data-testid="fps-cancel-build"
                  onClick={() => props.onSelectTowerToPlace(null)}
                  style={{ ...pillBtn, padding: "10px 14px", fontSize: 13 }}
                >
                  Cancel (B)
                </button>
              </div>
            )}

            <button
              type="button"
              data-testid="fps-fire-btn"
              onPointerDown={(e) => { e.stopPropagation(); props.onTouchFire(true); }}
              onPointerUp={(e) => { e.stopPropagation(); props.onTouchFire(false); }}
              onPointerLeave={() => props.onTouchFire(false)}
              onPointerCancel={() => props.onTouchFire(false)}
              style={{
                width: 80, height: 80, borderRadius: "50%",
                background: "radial-gradient(circle, #d9522c, #8c2814)",
                border: "3px solid #ffd88a", color: "#fff",
                fontWeight: 900, fontSize: 14, cursor: "pointer",
                pointerEvents: "auto", touchAction: "none", flex: "0 0 auto",
                boxShadow: "0 4px 16px rgba(0,0,0,0.55)",
              }}
            >
              FIRE
            </button>
          </div>

          <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 2, pointerEvents: "auto" }}>
            {props.towerOptions.map((tw) => {
              const active = props.buildActive && props.buildKind === tw.id;
              const afford = tw.free || props.cash >= tw.cost;
              return (
                <button
                  key={tw.id}
                  type="button"
                  data-testid={"fps-tower-" + tw.id}
                  onClick={() => props.onSelectTowerToPlace(active ? null : tw.id)}
                  style={{
                    ...pillBtn,
                    flex: "0 0 auto",
                    padding: "5px 9px",
                    background: active ? "#4d7824" : "rgba(32,22,14,0.85)",
                    borderColor: active ? "#a8f070" : afford ? "rgba(243,230,200,0.35)" : "rgba(243,230,200,0.14)",
                    opacity: afford ? 1 : 0.55,
                  }}
                >
                  <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", background: tw.color, marginRight: 5 }} />
                  {tw.short} · {tw.free ? "FREE" : "$" + tw.cost}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* SHOP MODAL */}
      {props.shopOpen && (
        <div style={modalBackdrop} data-testid="fps-shop">
          <div style={props.shopWide ? { ...modalCard, width: "min(760px, 100%)" } : modalCard}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
              {props.drawJohn && <ShopJohnPortrait drawJohn={props.drawJohn} />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: "Georgia, serif", fontSize: 20, fontWeight: 800, color: "#ffd866" }}>Cowboy John's Farm Shop · {"$"}{props.cash}</div>
                {props.drawJohn && <div data-testid="fps-shop-john-line" style={{ fontSize: 11, fontStyle: "italic", color: "#e8d6b0", lineHeight: 1.25 }}>Behind the counter: "Step right up, farmhand — guns, towers and supplies!"</div>}
              </div>
              <button type="button" data-testid="fps-shop-close" onClick={() => props.onSetShopOpen(false)} style={pillBtn}>Close (B)</button>
            </div>
            <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
              <button type="button" data-testid="shop-tab-gun" onClick={() => setShopTab("gun")} style={{ ...pillBtn, flex: 1, background: shopTab === "gun" ? "#7c521c" : undefined }}>🔫 Gun Upgrades</button>
              <button type="button" data-testid="shop-tab-towers" onClick={() => setShopTab("towers")} style={{ ...pillBtn, flex: 1, background: shopTab === "towers" ? "#7c521c" : undefined }}>🏰 Towers ({props.placedTowers.length})</button>
              <button type="button" data-testid="shop-tab-supplies" onClick={() => setShopTab("supplies")} style={{ ...pillBtn, flex: 1, background: shopTab === "supplies" ? "#7c521c" : undefined }}>🧪 Supplies</button>
            </div>

            {shopTab === "gun" && (
              <div style={{ display: "grid", gridTemplateColumns: props.shopWide ? "1fr 1fr" : "1fr", gap: 5 }}>
                {GUN_UPGRADES.map((u) => {
                  const lv = props.gun[u.id];
                  const cost = gunUpgradeCost(props.gun, u.id);
                  const canBuy = cost !== null && props.cash >= cost;
                  return (
                    <div key={u.id} style={{ background: "rgba(255,244,220,0.06)", border: "1px solid rgba(243,230,200,0.18)", borderRadius: 10, padding: "5px 8px", display: "flex", alignItems: "center", gap: 10 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 800, fontSize: 14 }}>{u.name} <span style={{ color: "#ffd866", fontSize: 12 }}>Lv {lv}/{u.costs.length}</span></div>
                        <div style={{ fontSize: 12, color: "#cbb896", marginTop: 2 }}>{u.desc}</div>
                        <div style={{ fontSize: 11, color: "#9ee078", marginTop: 3 }}>
                          Now: {u.statAt(lv)}{cost !== null ? " → Next: " + u.statAt(lv + 1) : " (MAX)"}
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid={"buy-gun-" + u.id}
                        disabled={!canBuy}
                        onClick={() => props.onBuyGunUpgrade(u.id)}
                        style={{ ...pillBtn, padding: "8px 12px", background: canBuy ? "#3f8a28" : "#44362a", opacity: canBuy ? 1 : 0.55 }}
                      >
                        {cost !== null ? "$" + cost : "MAX"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {shopTab === "towers" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ fontSize: 12, color: "#cbb896" }}>Pick a tower to place on South Field (even mid-wave!):</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  {props.towerOptions.map((tw) => (
                    <button
                      key={tw.id}
                      type="button"
                      data-testid={"fps-equip-" + tw.id}
                      onClick={() => { props.onSelectTowerToPlace(tw.id); props.onSetShopOpen(false); }}
                      style={{ ...pillBtn, textAlign: "left", padding: 8 }}
                    >
                      <div style={{ fontWeight: 800 }}>{tw.name}</div>
                      <div style={{ fontSize: 11, color: "#ffd866" }}>{tw.free ? "FREE" : "$" + tw.cost}</div>
                      <div style={{ fontSize: 11, color: "#cbb896", marginTop: 2 }}>{tw.role}</div>
                    </button>
                  ))}
                </div>
                {props.placedTowers.length > 0 && (
                  <>
                    <div style={{ fontSize: 13, fontWeight: 800, marginTop: 6, color: "#ffd866" }}>Placed Towers — Upgrade or Sell</div>
                    {props.placedTowers.map((pt) => (
                      <div key={pt.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "rgba(255,244,220,0.05)", padding: "6px 10px", borderRadius: 8 }}>
                        <span style={{ fontSize: 13, fontWeight: 700 }}>{pt.name} ({pt.a}/{pt.b})</span>
                        <button type="button" data-testid={"fps-open-placed-" + pt.id} onClick={() => { props.onSetShopOpen(false); props.onSetInspectTowerId(pt.id); }} style={pillBtn}>Upgrade</button>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}

            {shopTab === "supplies" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ background: "rgba(255,244,220,0.06)", border: "1px solid rgba(243,230,200,0.18)", borderRadius: 10, padding: 10, display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 800 }}>🌱 Plant Fertilizer</div>
                    <div style={{ fontSize: 12, color: "#cbb896" }}>Restores +15 Plant HP (up to {props.maxLives}).</div>
                  </div>
                  <button type="button" data-testid="buy-fertilizer" disabled={props.cash < 120 || props.lives >= props.maxLives} onClick={props.onBuyFertilizer} style={{ ...pillBtn, background: props.cash >= 120 && props.lives < props.maxLives ? "#3f8a28" : "#44362a" }}>$120</button>
                </div>
                <div style={{ background: "rgba(255,244,220,0.06)", border: "1px solid rgba(243,230,200,0.18)", borderRadius: 10, padding: 10, display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 800 }}>⚡ Ammo Overdrive</div>
                    <div style={{ fontSize: 12, color: "#cbb896" }}>15 seconds of +50% fire rate and 2× gun damage.</div>
                  </div>
                  <button type="button" data-testid="buy-overdrive" disabled={props.cash < 150} onClick={props.onBuyOverdrive} style={{ ...pillBtn, background: props.cash >= 150 ? "#7c521c" : "#44362a" }}>$150</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TOWER UPGRADE MODAL */}
      {props.inspectTower && (
        <div style={modalBackdrop} data-testid="fps-tower-modal">
          <div style={modalCard}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <div style={{ fontFamily: "Georgia, serif", fontSize: 19, fontWeight: 800, color: "#ffd866" }}>
                {props.inspectTower.name} ({props.inspectTower.a}/{props.inspectTower.b})
              </div>
              <button type="button" data-testid="fps-tower-close" onClick={() => props.onSetInspectTowerId(null)} style={pillBtn}>Close</button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <button
                type="button"
                data-testid="fps-upg-a"
                disabled={!props.inspectTower.canA}
                onClick={() => props.onUpgradeTower(props.inspectTower!.id, 0)}
                style={{ ...pillBtn, textAlign: "left", padding: 10, background: props.inspectTower.canA ? "#356624" : "#3a2e24", opacity: props.inspectTower.canA ? 1 : 0.6 }}
              >
                <div style={{ fontWeight: 800 }}>Path A: {props.inspectTower.nextA ? props.inspectTower.nextA.name + " · $" + props.inspectTower.nextA.cost : "Maxed / Locked"}</div>
                {props.inspectTower.nextA && <div style={{ fontSize: 12, color: "#d6c8a8", marginTop: 2 }}>{props.inspectTower.nextA.desc}</div>}
              </button>
              <button
                type="button"
                data-testid="fps-upg-b"
                disabled={!props.inspectTower.canB}
                onClick={() => props.onUpgradeTower(props.inspectTower!.id, 1)}
                style={{ ...pillBtn, textAlign: "left", padding: 10, background: props.inspectTower.canB ? "#356624" : "#3a2e24", opacity: props.inspectTower.canB ? 1 : 0.6 }}
              >
                <div style={{ fontWeight: 800 }}>Path B: {props.inspectTower.nextB ? props.inspectTower.nextB.name + " · $" + props.inspectTower.nextB.cost : "Maxed / Locked"}</div>
                {props.inspectTower.nextB && <div style={{ fontSize: 12, color: "#d6c8a8", marginTop: 2 }}>{props.inspectTower.nextB.desc}</div>}
              </button>
              <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                <button type="button" data-testid="fps-tgt-tower" onClick={() => props.onCycleTowerTarget(props.inspectTower!.id)} style={{ ...pillBtn, flex: 1 }}>Target: {props.inspectTower.tgt}</button>
                <button type="button" data-testid="fps-sell-tower" onClick={() => { props.onSellTower(props.inspectTower!.id); props.onSetInspectTowerId(null); }} style={{ ...pillBtn, flex: 1, background: "#7c261c", borderColor: "#e87060" }}>Sell (+{"$"}{props.inspectTower.spent})</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* LOOK & CONTROLLER SETTINGS MODAL */}
      {props.lookOpen && (
        <div style={modalBackdrop} data-testid="fps-look-modal">
          <div style={modalCard}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <div style={{ fontFamily: "Georgia, serif", fontSize: 19, fontWeight: 800, color: "#ffd866" }}>🎮 Look &amp; Controller Options</div>
              <button type="button" data-testid="fps-look-close" onClick={() => props.onSetLookOpen(false)} style={pillBtn}>Done</button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 13 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span>Horizontal Sensitivity: <b>{props.lookSettings.sensX.toFixed(2)}×</b></span>
                <input data-testid="look-sens-x" type="range" min={0.3} max={3.0} step={0.05} value={props.lookSettings.sensX} onChange={(e) => props.onUpdateLook({ sensX: parseFloat(e.target.value) })} />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span>Vertical Sensitivity: <b>{props.lookSettings.sensY.toFixed(2)}×</b></span>
                <input data-testid="look-sens-y" type="range" min={0.3} max={3.0} step={0.05} value={props.lookSettings.sensY} onChange={(e) => props.onUpdateLook({ sensY: parseFloat(e.target.value) })} />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span>Look Smoothing (buffer): <b>{Math.round(props.lookSettings.smoothing * 100)}%</b></span>
                <input data-testid="look-smooth" type="range" min={0} max={0.75} step={0.05} value={props.lookSettings.smoothing} onChange={(e) => props.onUpdateLook({ smoothing: parseFloat(e.target.value) })} />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span>Right-Stick Deadzone: <b>{Math.round(props.lookSettings.deadzone * 100)}%</b></span>
                <input data-testid="look-deadzone" type="range" min={0.05} max={0.35} step={0.01} value={props.lookSettings.deadzone} onChange={(e) => props.onUpdateLook({ deadzone: parseFloat(e.target.value) })} />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input data-testid="look-invert-y" type="checkbox" checked={props.lookSettings.invertY} onChange={(e) => props.onUpdateLook({ invertY: e.target.checked })} />
                <span>Invert Vertical Look (Y-Axis)</span>
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" data-testid="look-reset" onClick={props.onResetLook} style={{ ...pillBtn, flex: 1 }}>Reset Defaults</button>
              </div>
              <div style={{ fontSize: 11, color: "#cbb896", lineHeight: 1.45, borderTop: "1px solid rgba(243,230,200,0.16)", paddingTop: 8 }}>
                <b>Xbox Controller:</b> Left Stick move · Right Stick smooth look · RT shoot · LT zoom · LB/RB pick tower · X place/upgrade · Y shop · View start wave · Start pause.<br />
                <b>Keyboard/Mouse:</b> WASD move · Mouse/Arrows look · Click/Space shoot · 1–9 towers · E upgrade · B shop · G start wave.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Cowboy John behind the counter in the first-person shop, drawn with his existing portrait. */
function ShopJohnPortrait({ drawJohn }: { drawJohn: (c: CanvasRenderingContext2D, w: number, h: number, t: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const draw = (): void => {
    const cv = ref.current;
    if (!cv) return;
    const c = cv.getContext("2d");
    if (!c) return;
    const w = cv.width, h = cv.height;
    c.clearRect(0, 0, w, h);
    drawJohn(c, w, h, performance.now() / 1000);
    // wooden shop counter across the bottom, so John stands behind it
    c.fillStyle = "#8a5a2c"; c.fillRect(0, h * 0.8, w, h * 0.2);
    c.fillStyle = "#b07a3e"; c.fillRect(0, h * 0.8, w, h * 0.06);
    c.fillStyle = "#5a3618"; c.fillRect(0, h * 0.86, w, 2);
  };
  return (
    <canvas
      ref={(el) => { (ref as { current: HTMLCanvasElement | null }).current = el; draw(); }}
      data-testid="fps-shop-john"
      width={176}
      height={112}
      title="Cowboy John"
      style={{ width: 70, height: 44, flex: "0 0 auto", borderRadius: 8, border: "1px solid rgba(200,154,72,0.55)" }}
    />
  );
}
