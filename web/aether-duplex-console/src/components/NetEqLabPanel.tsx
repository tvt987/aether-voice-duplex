import React from "react";
import type { JitterSimResponse } from "../engines/duplexEngine";
import type { StudioTranslations } from "../i18n/translations";
import { NetEqJitterChartSvg } from "./NetEqJitterSvg";

interface NetworkPreset {
  label: string;
  jitter: number;
  loss: number;
  burst: number;
  rtt: number;
}

const NETWORK_PRESETS: NetworkPreset[] = [
  { label: "FIBER STUDIO", jitter: 8, loss: 0.2, burst: 1.0, rtt: 18 },
  { label: "OFFICE WIFI", jitter: 22, loss: 1.5, burst: 1.3, rtt: 34 },
  { label: "4G LTE COMMUTER", jitter: 52, loss: 5.5, burst: 1.8, rtt: 78 },
  { label: "CONGESTED 3G", jitter: 96, loss: 11.5, burst: 2.6, rtt: 165 },
];

export interface NetEqLabPanelProps {
  t: StudioTranslations;
  jitterMs: number;
  packetLossPct: number;
  burstRatio: number;
  networkRttMs: number;
  opusFecEnabled: boolean;
  jitterSim: JitterSimResponse;
  onSetJitterMs: (v: number) => void;
  onSetPacketLossPct: (v: number) => void;
  onSetBurstRatio: (v: number) => void;
  onSetNetworkRttMs: (v: number) => void;
  onToggleOpusFec: () => void;
}

export const NetEqLabPanel: React.FC<NetEqLabPanelProps> = ({
  t,
  jitterMs,
  packetLossPct,
  burstRatio,
  networkRttMs,
  opusFecEnabled,
  jitterSim,
  onSetJitterMs,
  onSetPacketLossPct,
  onSetBurstRatio,
  onSetNetworkRttMs,
  onToggleOpusFec,
}) => {
  return (
    <div className="lab-grid">
      <aside className="rack-panel">
        <div className="panel-header-row">
          <div>
            <div className="panel-eyebrow">{t.neteqCtrlEyebrow}</div>
            <div className="panel-title">{t.neteqCtrlTitle}</div>
          </div>
        </div>

        <div className="preset-row">
          {NETWORK_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              className="preset-btn"
              onClick={() => {
                onSetJitterMs(p.jitter);
                onSetPacketLossPct(p.loss);
                onSetBurstRatio(p.burst);
                onSetNetworkRttMs(p.rtt);
              }}
            >
              {p.label} ({p.jitter}ms / {p.loss}%)
            </button>
          ))}
        </div>

        <div className="param-list">
          <label className="param-item">
            <div className="param-top">
              <span className="param-label">{t.sliderJitter}</span>
              <span className="param-val">{jitterMs} ms</span>
            </div>
            <input
              type="range"
              className="studio-range"
              min={5}
              max={120}
              step={1}
              value={jitterMs}
              onChange={(e) => onSetJitterMs(Number(e.target.value))}
            />
          </label>

          <label className="param-item">
            <div className="param-top">
              <span className="param-label">{t.sliderLoss}</span>
              <span className="param-val">{packetLossPct.toFixed(1)}%</span>
            </div>
            <input
              type="range"
              className="studio-range range-amber"
              min={0}
              max={15}
              step={0.5}
              value={packetLossPct}
              onChange={(e) => onSetPacketLossPct(Number(e.target.value))}
            />
          </label>

          <label className="param-item">
            <div className="param-top">
              <span className="param-label">{t.sliderBurst}</span>
              <span className="param-val">{burstRatio.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              className="studio-range range-amber"
              min={1.0}
              max={4.0}
              step={0.1}
              value={burstRatio}
              onChange={(e) => onSetBurstRatio(Number(e.target.value))}
            />
          </label>

          <label className="param-item">
            <div className="param-top">
              <span className="param-label">{t.sliderRtt}</span>
              <span className="param-val">{networkRttMs} ms</span>
            </div>
            <input
              type="range"
              className="studio-range"
              min={10}
              max={300}
              step={2}
              value={networkRttMs}
              onChange={(e) => onSetNetworkRttMs(Number(e.target.value))}
            />
          </label>
        </div>

        <button
          type="button"
          className={`btn-studio ${opusFecEnabled ? "active-emerald" : "active-amber"}`}
          onClick={onToggleOpusFec}
        >
          OPUS IN-BAND FEC (useinbandfec={opusFecEnabled ? "1" : "0"}) //{" "}
          {opusFecEnabled ? t.opusFecEnabled : t.opusFecDisabled}
        </button>

        <div className="aec-meter-grid">
          <div className="mini-stat">
            <span className="mini-stat-label">{t.statFecEff}</span>
            <span className="mini-stat-val tele-emerald">{jitterSim.fec_recovery_efficiency_pct.toFixed(1)}%</span>
          </div>
          <div className="mini-stat">
            <span className="mini-stat-label">{t.statLateUnderruns}</span>
            <span className={`mini-stat-val ${jitterSim.late_discard_pct <= 0.5 ? "tele-cyan" : "tele-crimson"}`}>
              {jitterSim.late_discard_pct.toFixed(2)}%
            </span>
          </div>
          <div className="mini-stat">
            <span className="mini-stat-label">{t.statMosNoFec}</span>
            <span className="mini-stat-val tele-amber">{jitterSim.mos_without_fec.toFixed(2)}</span>
          </div>
          <div className="mini-stat">
            <span className="mini-stat-label">{t.statFecLift}</span>
            <span className="mini-stat-val tele-emerald">+{jitterSim.mos_gain_from_fec.toFixed(2)}</span>
          </div>
        </div>
      </aside>

      <section style={{ display: "flex", flexDirection: "column", gap: "14px", minWidth: 0 }}>
        <div className="kpi-strip-4">
          <div className="mini-stat">
            <span className="mini-stat-label">{t.kpiTargetDepth}</span>
            <span className="mini-stat-val tele-cyan">
              {jitterSim.target_buffer_ms.toFixed(1)} ms ({jitterSim.buffer_frames}f)
            </span>
          </div>
          <div className="mini-stat">
            <span className="mini-stat-label">{t.kpiFecRecovered}</span>
            <span className="mini-stat-val tele-emerald">{jitterSim.fec_recovered_pct.toFixed(2)}%</span>
          </div>
          <div className="mini-stat">
            <span className="mini-stat-label">{t.kpiPlcConcealed}</span>
            <span className={`mini-stat-val ${jitterSim.plc_concealed_pct <= 2 ? "tele-amber" : "tele-crimson"}`}>
              {jitterSim.plc_concealed_pct.toFixed(2)}%
            </span>
          </div>
          <div className="mini-stat">
            <span className="mini-stat-label">{t.kpiTransportMos}</span>
            <span className={`mini-stat-val ${jitterSim.mos_score >= 3.8 ? "tele-emerald" : "tele-amber"}`}>
              {jitterSim.mos_score.toFixed(2)} (R={jitterSim.r_factor.toFixed(0)})
            </span>
          </div>
        </div>

        <NetEqJitterChartSvg jitter={jitterSim} t={t} />

        <div className="rack-panel">
          <div className="panel-header-row">
            <div>
              <div className="panel-eyebrow">{t.rtpLogEyebrow}</div>
              <div className="panel-title">{t.rtpLogTitle}</div>
            </div>
            <span className="hud-badge badge-cyan">
              {t.effectiveDelivery} {jitterSim.effective_delivered_pct.toFixed(2)}%
            </span>
          </div>
          <div className="table-wrap">
            <table className="studio-table">
              <thead>
                <tr>
                  <th>{t.colRtpSeq}</th>
                  <th>{t.colTimeMs}</th>
                  <th>{t.colArrivalJitter}</th>
                  <th>{t.colNeteqDepth}</th>
                  <th>{t.colRecoveryStatus}</th>
                </tr>
              </thead>
              <tbody>
                {jitterSim.timeline.map((row) => (
                  <tr key={row.seq}>
                    <td>#{row.seq}</td>
                    <td>{row.timestamp_ms} ms</td>
                    <td>{row.arrival_jitter_ms.toFixed(2)} ms</td>
                    <td>{row.buffer_depth_ms.toFixed(2)} ms</td>
                    <td
                      className={
                        row.status === "DELIVERED"
                          ? "tele-cyan"
                          : row.status === "FEC_RECOVERED"
                            ? "tele-emerald"
                            : row.status === "PLC_CONCEALED"
                              ? "tele-amber"
                              : "tele-crimson"
                      }
                    >
                      {row.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
};

export default NetEqLabPanel;
