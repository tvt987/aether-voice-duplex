import React, { useMemo } from "react";
import {
  buildLiveKitAgentJsonConfig,
  buildWebRtcSdpFragment,
  type SlaAuditResponse,
} from "../engines/duplexEngine";
import type { StudioTranslations } from "../i18n/translations";

export interface SlaGatePanelProps {
  t: StudioTranslations;
  slaAudit: SlaAuditResponse;
  slaColorClass: string;
  copyFeedback: string;
  onApplyBaseline: () => void;
  onInjectFault: () => void;
  onCopyText: (label: string, content: string) => void;
  onDownloadFile: (filename: string, content: string, mime: string) => void;
}

export const SlaGatePanel: React.FC<SlaGatePanelProps> = ({
  t,
  slaAudit,
  slaColorClass,
  copyFeedback,
  onApplyBaseline,
  onInjectFault,
  onCopyText,
  onDownloadFile,
}) => {
  const sdpText = useMemo(() => buildWebRtcSdpFragment(slaAudit.recommended_config), [slaAudit]);
  const livekitJson = useMemo(() => buildLiveKitAgentJsonConfig(slaAudit), [slaAudit]);

  return (
    <>
      <div className="sla-banner">
        <div className="sla-score-wrap">
          <div className={`sla-big-score ${slaColorClass}`}>{slaAudit.score_pct.toFixed(1)}</div>
          <div>
            <div className="panel-eyebrow">{t.slaGateEyebrow}</div>
            <div className="panel-title">
              {t.slaStatusPrefix} {slaAudit.overall_status} // {slaAudit.passed_gates} {t.slaOf}{" "}
              {slaAudit.total_gates} {t.slaSatisfied}
            </div>
          </div>
        </div>

        <div className="transport-group">
          <button type="button" className="btn-studio active-emerald" onClick={onApplyBaseline}>
            {t.btnApplyBaseline}
          </button>
          <button type="button" className="btn-studio active-amber" onClick={onInjectFault}>
            {t.btnInjectFault}
          </button>
        </div>
      </div>

      <div className="sla-grid">
        {slaAudit.checks.map((check) => (
          <div key={check.id} className={`sla-card ${check.passed ? "pass" : "fail"}`}>
            <div className="sla-card-top">
              <span className="sla-card-title">{check.label}</span>
              <span className={`hud-badge ${check.passed ? "badge-emerald" : "badge-crimson"}`}>
                {check.passed ? "PASS" : "FAIL"}
              </span>
            </div>
            <div className="sla-numbers">
              <span>
                {t.slaActual}{" "}
                <strong className={check.passed ? "tele-emerald" : "tele-crimson"}>
                  {check.actual.toFixed(check.unit === "MOS" ? 2 : 1)} {check.unit}
                </strong>
              </span>
              <span>
                {t.slaTarget}{" "}
                <strong>
                  {check.comparator} {check.threshold} {check.unit}
                </strong>
              </span>
              <span>
                {t.slaMargin}{" "}
                <strong className={check.margin >= 0 ? "tele-cyan" : "tele-crimson"}>
                  {check.margin >= 0 ? "+" : ""}
                  {check.margin.toFixed(check.unit === "MOS" ? 2 : 1)} {check.unit}
                </strong>
              </span>
            </div>
            <div className="sla-remediation">{check.remediation}</div>
          </div>
        ))}
      </div>

      <div className="two-col-grid">
        <div className="rack-panel">
          <div className="panel-header-row">
            <div>
              <div className="panel-eyebrow">{t.sdpEyebrow}</div>
              <div className="panel-title">{t.sdpTitle}</div>
            </div>
            <div className="transport-group">
              <button
                type="button"
                className="btn-studio"
                onClick={() => onCopyText("WEBRTC SDP", sdpText)}
              >
                {t.copySdp}
              </button>
              <button
                type="button"
                className="btn-studio"
                onClick={() => onDownloadFile("aether-webrtc-opus.sdp", sdpText, "text/plain")}
              >
                {t.exportSdp}
              </button>
            </div>
          </div>
          <pre className="code-export-box">{sdpText}</pre>
        </div>

        <div className="rack-panel">
          <div className="panel-header-row">
            <div>
              <div className="panel-eyebrow">{t.livekitEyebrow}</div>
              <div className="panel-title">{t.livekitTitle}</div>
            </div>
            <div className="transport-group">
              <button
                type="button"
                className="btn-studio"
                onClick={() => onCopyText("LIVEKIT JSON", livekitJson)}
              >
                {t.copyJson}
              </button>
              <button
                type="button"
                className="btn-studio"
                onClick={() =>
                  onDownloadFile("aether-livekit-agent.json", livekitJson, "application/json")
                }
              >
                {t.exportJson}
              </button>
            </div>
          </div>
          <pre className="code-export-box">{livekitJson}</pre>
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

export default SlaGatePanel;
