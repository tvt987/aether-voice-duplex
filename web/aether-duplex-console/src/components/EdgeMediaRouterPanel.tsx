import React, { useMemo } from "react";
import {
  buildLiveKitSipTrunkYaml,
  buildVoiceOpsScorecardJson,
  EDGE_REGIONS,
  simulateEdgeMediaEconomics,
  type EdgeRegionId,
  type GpuTierId,
  type IceTransportMode,
  type SipCodecMode,
  type SlaAuditResponse,
} from "../engines/duplexEngine";
import type { StudioTranslations } from "../i18n/translations";
import { EdgeRttComparatorSvg, UnitEconomicsComparatorSvg } from "./EdgeMediaRouterSvg";

const REGION_SHORT_LABELS: Record<EdgeRegionId, string> = {
  "us-east": "US-EAST (ASHBURN)",
  "eu-frankfurt": "EU-FRANKFURT",
  "sg-asia": "SG-ASIA (SINGAPORE)",
  "tyo-edge": "TYO-EDGE (TOKYO)",
};

const CALL_PRESETS = [250, 1000, 2500, 5000] as const;

export interface EdgeMediaRouterPanelProps {
  t: StudioTranslations;
  slaAudit: SlaAuditResponse;
  opusFecEnabled: boolean;
  jitterMs: number;
  packetLossPct: number;
  callerRegion: EdgeRegionId;
  sfuRegion: EdgeRegionId;
  iceTransport: IceTransportMode;
  turnFallbackPct: number;
  pstnSipEnabled: boolean;
  sipCodec: SipCodecMode;
  concurrentCalls: number;
  gpuTier: GpuTierId;
  utilizationTargetPct: number;
  copyFeedback: string;
  onSetCallerRegion: (r: EdgeRegionId) => void;
  onSetSfuRegion: (r: EdgeRegionId) => void;
  onSetIceTransport: (m: IceTransportMode) => void;
  onSetTurnFallbackPct: (v: number) => void;
  onTogglePstnSip: () => void;
  onSetSipCodec: (c: SipCodecMode) => void;
  onSetConcurrentCalls: (v: number) => void;
  onSetGpuTier: (g: GpuTierId) => void;
  onSetUtilizationTargetPct: (v: number) => void;
  onCopyText: (label: string, content: string) => void;
  onDownloadFile: (filename: string, content: string, mime: string) => void;
}

export const EdgeMediaRouterPanel: React.FC<EdgeMediaRouterPanelProps> = ({
  t,
  slaAudit,
  opusFecEnabled,
  jitterMs,
  packetLossPct,
  callerRegion,
  sfuRegion,
  iceTransport,
  turnFallbackPct,
  pstnSipEnabled,
  sipCodec,
  concurrentCalls,
  gpuTier,
  utilizationTargetPct,
  copyFeedback,
  onSetCallerRegion,
  onSetSfuRegion,
  onSetIceTransport,
  onSetTurnFallbackPct,
  onTogglePstnSip,
  onSetSipCodec,
  onSetConcurrentCalls,
  onSetGpuTier,
  onSetUtilizationTargetPct,
  onCopyText,
  onDownloadFile,
}) => {
  const edgeEcon = useMemo(
    () =>
      simulateEdgeMediaEconomics({
        caller_region: callerRegion,
        sfu_region: sfuRegion,
        ice_transport: iceTransport,
        turn_fallback_pct: turnFallbackPct,
        pstn_sip_enabled: pstnSipEnabled,
        sip_codec: sipCodec,
        concurrent_calls: concurrentCalls,
        gpu_tier: gpuTier,
        utilization_target_pct: utilizationTargetPct,
        opus_fec_enabled: opusFecEnabled,
        jitter_ms: jitterMs,
        packet_loss_pct: packetLossPct,
      }),
    [
      callerRegion,
      sfuRegion,
      iceTransport,
      turnFallbackPct,
      pstnSipEnabled,
      sipCodec,
      concurrentCalls,
      gpuTier,
      utilizationTargetPct,
      opusFecEnabled,
      jitterMs,
      packetLossPct,
    ]
  );

  const sipTrunkYaml = useMemo(
    () => buildLiveKitSipTrunkYaml(edgeEcon, slaAudit),
    [edgeEcon, slaAudit]
  );
  const voiceOpsJson = useMemo(
    () => buildVoiceOpsScorecardJson(edgeEcon, slaAudit),
    [edgeEcon, slaAudit]
  );

  return (
    <>
      <div className="lab-grid">
        <aside className="rack-panel">
          <div className="panel-header-row">
            <div>
              <div className="panel-eyebrow">{t.edgeCtrlEyebrow}</div>
              <div className="panel-title">{t.edgeCtrlTitle}</div>
            </div>
            <span
              className={`hud-badge ${
                sfuRegion === edgeEcon.optimal_sfu_region ? "badge-emerald" : "badge-amber"
              }`}
            >
              {sfuRegion === edgeEcon.optimal_sfu_region
                ? t.optimalPopBadge
                : t.suboptimalPopBadge}
            </span>
          </div>

          <div className="field-group">
            <div className="field-label-row">
              <span>{t.callerOriginLabel}</span>
            </div>
            <div className="chip-grid-2">
              {EDGE_REGIONS.map((rid) => (
                <button
                  key={`caller-${rid}`}
                  type="button"
                  className={`chip-btn ${callerRegion === rid ? "active" : ""}`}
                  onClick={() => onSetCallerRegion(rid)}
                >
                  {REGION_SHORT_LABELS[rid]}
                </button>
              ))}
            </div>
          </div>

          <div className="field-group">
            <div className="field-label-row">
              <span>{t.sfuPlacementLabel}</span>
              {sfuRegion !== edgeEcon.optimal_sfu_region && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => onSetSfuRegion(edgeEcon.optimal_sfu_region)}
                >
                  {t.snapOptimalPop}
                </button>
              )}
            </div>
            <div className="chip-grid-2">
              {EDGE_REGIONS.map((rid) => (
                <button
                  key={`sfu-${rid}`}
                  type="button"
                  className={`chip-btn ${sfuRegion === rid ? "active-emerald" : ""}`}
                  onClick={() => onSetSfuRegion(rid)}
                >
                  {REGION_SHORT_LABELS[rid]}
                </button>
              ))}
            </div>
          </div>

          <div className="field-group">
            <div className="field-label-row">
              <span>{t.iceTransportLabel}</span>
            </div>
            <div className="param-list" style={{ gap: "6px" }}>
              <button
                type="button"
                className={`chip-btn ${iceTransport === "direct_ice_udp" ? "active-emerald" : ""}`}
                onClick={() => onSetIceTransport("direct_ice_udp")}
              >
                {t.iceDirect}
              </button>
              <button
                type="button"
                className={`chip-btn ${iceTransport === "turn_udp" ? "active-amber" : ""}`}
                onClick={() => onSetIceTransport("turn_udp")}
              >
                {t.iceTurnUdp}
              </button>
              <button
                type="button"
                className={`chip-btn ${iceTransport === "turn_tls_443" ? "active-amber" : ""}`}
                onClick={() => onSetIceTransport("turn_tls_443")}
              >
                {t.iceTurnTls}
              </button>
            </div>
          </div>

          {iceTransport === "direct_ice_udp" && (
            <label className="param-item">
              <div className="param-top">
                <span className="param-label">{t.sliderTurnFallback}</span>
                <span className="param-val">{turnFallbackPct}%</span>
              </div>
              <input
                type="range"
                className="studio-range range-amber"
                min={0}
                max={60}
                step={2}
                value={turnFallbackPct}
                onChange={(e) => onSetTurnFallbackPct(Number(e.target.value))}
              />
            </label>
          )}

          <div className="field-group">
            <div className="field-label-row">
              <span>{t.pstnBridgeLabel}</span>
            </div>
            <button
              type="button"
              className={`btn-studio ${pstnSipEnabled ? "active-amber" : "active-emerald"}`}
              onClick={onTogglePstnSip}
            >
              {pstnSipEnabled ? t.pstnEnabledBtn : t.pstnDisabledBtn}
            </button>
          </div>

          {pstnSipEnabled && (
            <div className="field-group">
              <div className="field-label-row">
                <span>{t.sipCodecLabel}</span>
              </div>
              <div className="param-list" style={{ gap: "6px" }}>
                <button
                  type="button"
                  className={`chip-btn ${sipCodec === "g711_ulaw" ? "active-amber" : ""}`}
                  onClick={() => onSetSipCodec("g711_ulaw")}
                >
                  {t.sipG711}
                </button>
                <button
                  type="button"
                  className={`chip-btn ${sipCodec === "g722_wideband" ? "active" : ""}`}
                  onClick={() => onSetSipCodec("g722_wideband")}
                >
                  {t.sipG722}
                </button>
              </div>
            </div>
          )}

          <div className="panel-header-row" style={{ marginTop: "4px" }}>
            <div>
              <div className="panel-eyebrow">{t.clusterSizingEyebrow}</div>
              <div className="panel-title">{t.clusterSizingTitle}</div>
            </div>
          </div>

          <div className="preset-row">
            {CALL_PRESETS.map((calls) => (
              <button
                key={calls}
                type="button"
                className={`chip-btn ${concurrentCalls === calls ? "active" : ""}`}
                onClick={() => onSetConcurrentCalls(calls)}
              >
                {calls.toLocaleString()} CALLS
              </button>
            ))}
          </div>

          <div className="param-list">
            <label className="param-item">
              <div className="param-top">
                <span className="param-label">{t.sliderConcurrentCalls}</span>
                <span className="param-val">{concurrentCalls.toLocaleString()}</span>
              </div>
              <input
                type="range"
                className="studio-range"
                min={100}
                max={5000}
                step={50}
                value={concurrentCalls}
                onChange={(e) => onSetConcurrentCalls(Number(e.target.value))}
              />
            </label>

            <div className="field-group">
              <div className="field-label-row">
                <span>{t.gpuTierLabel}</span>
              </div>
              <div className="chip-grid-2">
                <button
                  type="button"
                  className={`chip-btn ${gpuTier === "h100_80gb" ? "active-emerald" : ""}`}
                  onClick={() => onSetGpuTier("h100_80gb")}
                >
                  H100 80GB (36/GPU)
                </button>
                <button
                  type="button"
                  className={`chip-btn ${gpuTier === "l40s_48gb" ? "active" : ""}`}
                  onClick={() => onSetGpuTier("l40s_48gb")}
                >
                  L40S 48GB (18/GPU)
                </button>
              </div>
            </div>

            <label className="param-item">
              <div className="param-top">
                <span className="param-label">{t.sliderUtilTarget}</span>
                <span className="param-val">{utilizationTargetPct}%</span>
              </div>
              <input
                type="range"
                className="studio-range range-emerald"
                min={50}
                max={88}
                step={2}
                value={utilizationTargetPct}
                onChange={(e) => onSetUtilizationTargetPct(Number(e.target.value))}
              />
            </label>
          </div>
        </aside>

        <section style={{ display: "flex", flexDirection: "column", gap: "14px", minWidth: 0 }}>
          <div className="kpi-strip-4">
            <div className="mini-stat">
              <span className="mini-stat-label">{t.kpiEdgeRtt}</span>
              <span
                className={`mini-stat-val ${
                  edgeEcon.meets_150ms_edge_budget ? "tele-cyan" : "tele-crimson"
                }`}
              >
                {edgeEcon.total_edge_rtt_ms.toFixed(0)} ms
              </span>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">{t.kpiNativeCost1k}</span>
              <span className="mini-stat-val tele-emerald">
                ${edgeEcon.native_s2s.total_cost_per_1k_min_usd.toFixed(2)}
              </span>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">{t.kpiCascadedCost1k}</span>
              <span className="mini-stat-val tele-amber">
                ${edgeEcon.cascaded.total_cost_per_1k_min_usd.toFixed(2)}
              </span>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">{t.kpiUnitSavings}</span>
              <span className="mini-stat-val tele-emerald">
                -${edgeEcon.savings_per_1k_min_usd.toFixed(2)} ({edgeEcon.savings_pct.toFixed(1)}%)
              </span>
            </div>
          </div>

          <div className="kpi-strip-4">
            <div className="mini-stat">
              <span className="mini-stat-label">{t.kpiNativeCluster}</span>
              <span className="mini-stat-val tele-emerald">
                {edgeEcon.native_s2s.gpus_required} GPU / {edgeEcon.native_s2s.sfu_nodes_32c} SFU
              </span>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">{t.kpiCascadedCluster}</span>
              <span className="mini-stat-val tele-amber">
                {edgeEcon.cascaded.gpus_required} GPU / {edgeEcon.cascaded.sfu_nodes_32c} SFU
              </span>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">{t.kpiMonthlyRunrate}</span>
              <span className="mini-stat-val tele-cyan">
                ${Math.round(edgeEcon.native_s2s.monthly_runrate_usd).toLocaleString()} / mo
              </span>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">{t.kpiEdgeMos}</span>
              <span
                className={`mini-stat-val ${
                  edgeEcon.effective_mos >= 3.8 ? "tele-emerald" : "tele-amber"
                }`}
              >
                {edgeEcon.effective_mos.toFixed(2)} / 4.50
              </span>
            </div>
          </div>

          <EdgeRttComparatorSvg edge={edgeEcon} t={t} onSelectSfuRegion={onSetSfuRegion} />

          <UnitEconomicsComparatorSvg edge={edgeEcon} t={t} />

          <div className="rack-panel">
            <div className="panel-header-row">
              <div>
                <div className="panel-eyebrow">{t.regionMatrixEyebrow}</div>
                <div className="panel-title">{t.regionMatrixTitle}</div>
              </div>
              <span className="hud-badge badge-cyan">
                {edgeEcon.gb_per_1k_voice_min.toFixed(3)} GB / 1K MIN
              </span>
            </div>
            <div className="table-wrap">
              <table className="studio-table">
                <thead>
                  <tr>
                    <th>{t.colPopRegion}</th>
                    <th>{t.colBackboneRtt}</th>
                    <th>{t.colTurnPenalty}</th>
                    <th>{t.colSipPenalty}</th>
                    <th>{t.colTotalRtt}</th>
                    <th>{t.colNativeP50}</th>
                    <th>{t.colEdgeMos}</th>
                    <th>{t.colNative1k}</th>
                    <th>{t.colCascaded1k}</th>
                  </tr>
                </thead>
                <tbody>
                  {edgeEcon.region_matrix.map((row) => (
                    <tr
                      key={row.region_id}
                      className={`row-clickable ${row.is_active_sfu ? "row-active" : ""}`}
                      onClick={() => onSetSfuRegion(row.region_id)}
                    >
                      <td className={row.is_active_sfu ? "tele-cyan" : ""}>
                        {row.region_label} {row.is_optimal_rtt ? "[OPT]" : ""}
                      </td>
                      <td>{row.base_backbone_rtt_ms.toFixed(0)} ms</td>
                      <td className={row.turn_relay_overhead_ms > 0 ? "tele-amber" : ""}>
                        +{row.turn_relay_overhead_ms.toFixed(0)} ms
                      </td>
                      <td className={row.sip_transcode_penalty_ms > 0 ? "tele-crimson" : ""}>
                        +{row.sip_transcode_penalty_ms.toFixed(0)} ms
                      </td>
                      <td className={row.meets_150ms_edge_budget ? "tele-emerald" : "tele-crimson"}>
                        {row.total_edge_rtt_ms.toFixed(0)} ms
                      </td>
                      <td>{row.native_p50_e2e_ms.toFixed(0)} ms</td>
                      <td className={row.effective_mos >= 3.8 ? "tele-emerald" : "tele-amber"}>
                        {row.effective_mos.toFixed(2)}
                      </td>
                      <td className="tele-emerald">${row.native_cost_per_1k_min_usd.toFixed(2)}</td>
                      <td className="tele-amber">${row.cascaded_cost_per_1k_min_usd.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      <div className="two-col-grid">
        <div className="rack-panel">
          <div className="panel-header-row">
            <div>
              <div className="panel-eyebrow">{t.yamlExportEyebrow}</div>
              <div className="panel-title">{t.yamlExportTitle}</div>
            </div>
            <div className="transport-group">
              <button
                type="button"
                className="btn-studio"
                onClick={() => onCopyText("LIVEKIT SIP YAML", sipTrunkYaml)}
              >
                {t.copyYaml}
              </button>
              <button
                type="button"
                className="btn-studio"
                onClick={() =>
                  onDownloadFile("aether-edge-sip-trunk.yaml", sipTrunkYaml, "text/yaml")
                }
              >
                {t.exportYaml}
              </button>
            </div>
          </div>
          <pre className="code-export-box">{sipTrunkYaml}</pre>
        </div>

        <div className="rack-panel">
          <div className="panel-header-row">
            <div>
              <div className="panel-eyebrow">{t.scorecardExportEyebrow}</div>
              <div className="panel-title">{t.scorecardExportTitle}</div>
            </div>
            <div className="transport-group">
              <button
                type="button"
                className="btn-studio"
                onClick={() => onCopyText("VOICE OPS JSON", voiceOpsJson)}
              >
                {t.copyJson}
              </button>
              <button
                type="button"
                className="btn-studio"
                onClick={() =>
                  onDownloadFile(
                    "aether-voice-ops-scorecard.json",
                    voiceOpsJson,
                    "application/json"
                  )
                }
              >
                {t.exportJson}
              </button>
            </div>
          </div>
          <pre className="code-export-box">{voiceOpsJson}</pre>
        </div>
      </div>

      {copyFeedback && (
        <div className="hud-badge badge-emerald" style={{ alignSelf: "flex-end" }}>
          {copyFeedback}
        </div>
      )}
    </>
  );
};

export default EdgeMediaRouterPanel;
