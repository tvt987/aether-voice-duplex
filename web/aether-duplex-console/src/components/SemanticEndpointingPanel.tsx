import React, { useMemo, useState } from "react";
import {
  buildEndpointingPolicyJson,
  simulateSemanticEndpointing,
  type UtteranceProfileId,
} from "../engines/duplexEngine";
import type { StudioTranslations } from "../i18n/translations";
import { EndpointingParetoSvg } from "./EndpointingParetoSvg";

interface UtterancePreset {
  id: UtteranceProfileId;
  pitchWeight: number;
  syntaxProb: number;
  pitchProb: number;
  fillerRate: number;
  transcript: string;
}

const UTTERANCE_PRESETS: readonly UtterancePreset[] = [
  {
    id: "english_conversational",
    pitchWeight: 0.3,
    syntaxProb: 0.86,
    pitchProb: 0.84,
    fillerRate: 18,
    transcript: '"Sure, let me pull up the invoice... uh [340ms pause]... okay it is settled."',
  },
  {
    id: "vietnamese_tonal",
    pitchWeight: 0.22,
    syntaxProb: 0.88,
    pitchProb: 0.84,
    fillerRate: 18,
    transcript: '"Dạ để em kiểm tra đơn hàng... ừm [380ms pause]... hệ thống báo hoàn tất rồi ạ."',
  },
  {
    id: "mixed_code_switching",
    pitchWeight: 0.25,
    syntaxProb: 0.86,
    pitchProb: 0.84,
    fillerRate: 20,
    transcript: '"Anh deploy cụm Kubernetes lên Ashburn... ừm [420ms pause]... bật TURN-TLS 443 nha."',
  },
  {
    id: "hesitant_technical",
    pitchWeight: 0.28,
    syntaxProb: 0.84,
    pitchProb: 0.82,
    fillerRate: 26,
    transcript: '"Wait, check p95 tail latency... let me see [470ms pause]... down to 335ms with NetEQ."',
  },
];

export interface SemanticEndpointingPanelProps {
  t: StudioTranslations;
  copyFeedback: string;
  onCopyText: (label: string, content: string) => void;
  onDownloadFile: (filename: string, content: string, mime: string) => void;
}

export const SemanticEndpointingPanel: React.FC<SemanticEndpointingPanelProps> = ({
  t,
  copyFeedback,
  onCopyText,
  onDownloadFile,
}) => {
  const [profileId, setProfileId] = useState<UtteranceProfileId>("english_conversational");
  const [fixedVadMs, setFixedVadMs] = useState<number>(250);
  const [eoqThreshold, setEoqThreshold] = useState<number>(0.78);
  const [pitchWeight, setPitchWeight] = useState<number>(0.3);
  const [syntaxProb, setSyntaxProb] = useState<number>(0.86);
  const [pitchProb, setPitchProb] = useState<number>(0.84);
  const [fillerRate, setFillerRate] = useState<number>(18);
  const [ambientSnrDb, setAmbientSnrDb] = useState<number>(22);

  const activePreset =
    UTTERANCE_PRESETS.find((p) => p.id === profileId) ?? UTTERANCE_PRESETS[0];

  const endpointing = useMemo(
    () =>
      simulateSemanticEndpointing({
        utterance_profile: profileId,
        fixed_vad_silence_ms: fixedVadMs,
        semantic_eoq_threshold: eoqThreshold,
        prosodic_pitch_weight: pitchWeight,
        syntactic_completeness_prob: syntaxProb,
        pitch_fall_confidence: pitchProb,
        filler_hesitation_rate_pct: fillerRate,
        background_noise_snr_db: ambientSnrDb,
      }),
    [profileId, fixedVadMs, eoqThreshold, pitchWeight, syntaxProb, pitchProb, fillerRate, ambientSnrDb]
  );

  const policyJson = useMemo(() => buildEndpointingPolicyJson(endpointing), [endpointing]);

  const applyPreset = (preset: UtterancePreset) => {
    setProfileId(preset.id);
    setPitchWeight(preset.pitchWeight);
    setSyntaxProb(preset.syntaxProb);
    setPitchProb(preset.pitchProb);
    setFillerRate(preset.fillerRate);
  };

  const presetLabel = (id: UtteranceProfileId): string => {
    switch (id) {
      case "english_conversational":
        return t.eoqPresetEn;
      case "vietnamese_tonal":
        return t.eoqPresetVi;
      case "mixed_code_switching":
        return t.eoqPresetMixed;
      case "hesitant_technical":
        return t.eoqPresetTech;
    }
  };

  const comparisonRows = [
    {
      key: "semantic",
      engine: "NEURAL SEMANTIC EOQ",
      config: `p>=${endpointing.semantic_eoq.eoq_threshold.toFixed(2)} | wF0=${pitchWeight.toFixed(2)}`,
      latency: endpointing.semantic_eoq.turn_latency_ms,
      cutoff: endpointing.semantic_eoq.false_cutoff_pct,
      delta: "PARETO OPTIMAL",
      highlight: true,
      onClick: () => setEoqThreshold(0.78),
    },
    {
      key: "fixed250",
      engine: "FIXED VAD (AGGRESSIVE)",
      config: "250ms silence",
      latency: endpointing.fixed_vad.aggressive_250ms_latency_ms,
      cutoff: endpointing.fixed_vad.aggressive_250ms_cutoff_pct,
      delta: `+${endpointing.cutoff_reduction_vs_250ms_pct.toFixed(1)}% false cuts`,
      highlight: fixedVadMs === 250,
      onClick: () => setFixedVadMs(250),
    },
    {
      key: "fixed500",
      engine: "FIXED VAD (BALANCED)",
      config: "500ms silence",
      latency:
        endpointing.fixed_vad_curve.find((p) => p.param_value === 450)?.turn_latency_ms ?? 700,
      cutoff:
        endpointing.fixed_vad_curve.find((p) => p.param_value === 450)?.false_cutoff_pct ?? 13.5,
      delta: "+480ms dead air",
      highlight: fixedVadMs >= 450 && fixedVadMs <= 550,
      onClick: () => setFixedVadMs(450),
    },
    {
      key: "fixed900",
      engine: "FIXED VAD (CONSERVATIVE)",
      config: "900ms silence",
      latency: endpointing.fixed_vad.conservative_900ms_latency_ms,
      cutoff: endpointing.fixed_vad.conservative_900ms_cutoff_pct,
      delta: `+${endpointing.latency_saved_vs_900ms_ms.toFixed(0)}ms dead air`,
      highlight: fixedVadMs === 900,
      onClick: () => setFixedVadMs(900),
    },
  ];

  return (
    <>
      <div className="lab-grid">
        <aside className="rack-panel">
          <div className="panel-header-row">
            <div>
              <div className="panel-eyebrow">{t.eoqCtrlEyebrow}</div>
              <div className="panel-title">{t.eoqCtrlTitle}</div>
            </div>
            <span
              className={`hud-badge ${
                endpointing.semantic_eoq.meets_target_pareto_zone
                  ? "badge-emerald"
                  : "badge-amber"
              }`}
            >
              {endpointing.semantic_eoq.meets_target_pareto_zone
                ? t.paretoDominantBadge
                : t.paretoWatchBadge}
            </span>
          </div>

          <div className="field-group">
            <div className="field-label-row">
              <span>{t.eoqPresetLabel}</span>
            </div>
            <div className="chip-grid-2">
              {UTTERANCE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`chip-btn ${profileId === preset.id ? "active" : ""}`}
                  onClick={() => applyPreset(preset)}
                >
                  {presetLabel(preset.id)}
                </button>
              ))}
            </div>
          </div>

          <div className="utterance-quote-box">
            <div className="mini-stat-label">{t.eoqSampleTranscriptLabel}</div>
            <div className="utterance-quote-text">{activePreset.transcript}</div>
          </div>

          <div className="field-group">
            <div className="field-label-row">
              <span>{t.eoqFixedVadQuickLabel}</span>
            </div>
            <div className="chip-grid-2">
              <button
                type="button"
                className={`chip-btn ${fixedVadMs === 250 ? "active-amber" : ""}`}
                onClick={() => setFixedVadMs(250)}
              >
                {t.eoqBtn250ms}
              </button>
              <button
                type="button"
                className={`chip-btn ${fixedVadMs === 900 ? "active-amber" : ""}`}
                onClick={() => setFixedVadMs(900)}
              >
                {t.eoqBtn900ms}
              </button>
            </div>
          </div>

          <div className="param-list">
            <label className="param-item">
              <div className="param-top">
                <span className="param-label">{t.sliderFixedVad}</span>
                <span className="param-val">{fixedVadMs} ms</span>
              </div>
              <input
                type="range"
                className="studio-range range-amber"
                min={150}
                max={1100}
                step={25}
                value={fixedVadMs}
                onChange={(e) => setFixedVadMs(Number(e.target.value))}
              />
            </label>

            <label className="param-item">
              <div className="param-top">
                <span className="param-label">{t.sliderEoqThreshold}</span>
                <span className="param-val">{eoqThreshold.toFixed(2)}</span>
              </div>
              <input
                type="range"
                className="studio-range range-emerald"
                min={0.5}
                max={0.94}
                step={0.02}
                value={eoqThreshold}
                onChange={(e) => setEoqThreshold(Number(e.target.value))}
              />
            </label>

            <label className="param-item">
              <div className="param-top">
                <span className="param-label">{t.sliderPitchWeight}</span>
                <span className="param-val">{pitchWeight.toFixed(2)}</span>
              </div>
              <input
                type="range"
                className="studio-range"
                min={0.0}
                max={0.6}
                step={0.02}
                value={pitchWeight}
                onChange={(e) => setPitchWeight(Number(e.target.value))}
              />
            </label>

            <label className="param-item">
              <div className="param-top">
                <span className="param-label">{t.sliderSyntaxProb}</span>
                <span className="param-val">{(syntaxProb * 100).toFixed(0)}%</span>
              </div>
              <input
                type="range"
                className="studio-range range-emerald"
                min={0.2}
                max={0.98}
                step={0.02}
                value={syntaxProb}
                onChange={(e) => setSyntaxProb(Number(e.target.value))}
              />
            </label>

            <label className="param-item">
              <div className="param-top">
                <span className="param-label">{t.sliderPitchProb}</span>
                <span className="param-val">{(pitchProb * 100).toFixed(0)}%</span>
              </div>
              <input
                type="range"
                className="studio-range"
                min={0.2}
                max={0.98}
                step={0.02}
                value={pitchProb}
                onChange={(e) => setPitchProb(Number(e.target.value))}
              />
            </label>

            <label className="param-item">
              <div className="param-top">
                <span className="param-label">{t.sliderFillerRate}</span>
                <span className="param-val">{fillerRate}%</span>
              </div>
              <input
                type="range"
                className="studio-range range-amber"
                min={0}
                max={45}
                step={1}
                value={fillerRate}
                onChange={(e) => setFillerRate(Number(e.target.value))}
              />
            </label>

            <label className="param-item">
              <div className="param-top">
                <span className="param-label">{t.sliderAmbientSnr}</span>
                <span className="param-val">{ambientSnrDb} dB</span>
              </div>
              <input
                type="range"
                className="studio-range"
                min={6}
                max={36}
                step={1}
                value={ambientSnrDb}
                onChange={(e) => setAmbientSnrDb(Number(e.target.value))}
              />
            </label>
          </div>
        </aside>

        <section style={{ display: "flex", flexDirection: "column", gap: "14px", minWidth: 0 }}>
          <div className="kpi-strip-4">
            <div className="mini-stat">
              <span className="mini-stat-label">{t.kpiSemTurnGap}</span>
              <span
                className={`mini-stat-val ${
                  endpointing.semantic_eoq.turn_latency_ms <= 300 ? "tele-cyan" : "tele-amber"
                }`}
              >
                {endpointing.semantic_eoq.turn_latency_ms.toFixed(0)} ms
              </span>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">{t.kpiSemFalseCut}</span>
              <span
                className={`mini-stat-val ${
                  endpointing.semantic_eoq.false_cutoff_pct <= 3.5 ? "tele-emerald" : "tele-crimson"
                }`}
              >
                {endpointing.semantic_eoq.false_cutoff_pct.toFixed(2)}%
              </span>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">{t.kpiCutReduction}</span>
              <span className="mini-stat-val tele-emerald">
                -{endpointing.cutoff_reduction_vs_250ms_pct.toFixed(1)}%
              </span>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">{t.kpiLatSaved}</span>
              <span className="mini-stat-val tele-cyan">
                -{endpointing.latency_saved_vs_900ms_ms.toFixed(0)} ms
              </span>
            </div>
          </div>

          <div className="kpi-strip-4">
            <div className="mini-stat">
              <span className="mini-stat-label">{t.kpiFusedEoq}</span>
              <span className="mini-stat-val tele-emerald">
                {(endpointing.semantic_eoq.fused_eoq_prob * 100).toFixed(1)}%
              </span>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">{t.kpiFixed250Cut}</span>
              <span className="mini-stat-val tele-crimson">
                {endpointing.fixed_vad.aggressive_250ms_cutoff_pct.toFixed(1)}%
              </span>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">{t.kpiFixed900Lat}</span>
              <span className="mini-stat-val tele-amber">
                {endpointing.fixed_vad.conservative_900ms_latency_ms.toFixed(0)} ms
              </span>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">{t.kpiParetoStatus}</span>
              <span
                className={`mini-stat-val ${
                  endpointing.pareto_dominates_fixed_250ms && endpointing.pareto_dominates_fixed_900ms
                    ? "tele-emerald"
                    : "tele-amber"
                }`}
              >
                {endpointing.pareto_dominates_fixed_250ms && endpointing.pareto_dominates_fixed_900ms
                  ? "DOMINATES"
                  : "PARTIAL"}
              </span>
            </div>
          </div>

          <EndpointingParetoSvg
            endpointing={endpointing}
            t={t}
            onSelectFixedVadMs={setFixedVadMs}
            onSelectEoqThreshold={setEoqThreshold}
          />

          <div className="rack-panel">
            <div className="panel-header-row">
              <div>
                <div className="panel-eyebrow">{t.eoqMatrixEyebrow}</div>
                <div className="panel-title">{t.eoqMatrixTitle}</div>
              </div>
              <span className="hud-badge badge-cyan">
                SYNTAX {(endpointing.semantic_eoq.effective_syntax_prob * 100).toFixed(0)}% / F0{" "}
                {(endpointing.semantic_eoq.effective_pitch_prob * 100).toFixed(0)}%
              </span>
            </div>
            <div className="table-wrap">
              <table className="studio-table">
                <thead>
                  <tr>
                    <th>{t.colStrategy}</th>
                    <th>{t.colConfig}</th>
                    <th>{t.colTurnGapMs}</th>
                    <th>{t.colFalseCutoff}</th>
                    <th>{t.colDeltaSemantic}</th>
                  </tr>
                </thead>
                <tbody>
                  {comparisonRows.map((row) => (
                    <tr
                      key={row.key}
                      className={`row-clickable ${row.highlight ? "row-active" : ""}`}
                      onClick={row.onClick}
                    >
                      <td className={row.key === "semantic" ? "tele-emerald" : ""}>{row.engine}</td>
                      <td>{row.config}</td>
                      <td className={row.latency <= 300 ? "tele-cyan" : "tele-amber"}>
                        {row.latency.toFixed(0)} ms
                      </td>
                      <td className={row.cutoff <= 3.5 ? "tele-emerald" : "tele-crimson"}>
                        {row.cutoff.toFixed(2)}%
                      </td>
                      <td className={row.key === "semantic" ? "tele-emerald" : "tele-amber"}>
                        {row.delta}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      <div className="rack-panel">
        <div className="panel-header-row">
          <div>
            <div className="panel-eyebrow">{t.eoqPolicyExportEyebrow}</div>
            <div className="panel-title">{t.eoqPolicyExportTitle}</div>
          </div>
          <div className="transport-group">
            <button
              type="button"
              className="btn-studio"
              onClick={() => onCopyText("ENDPOINTING POLICY JSON", policyJson)}
            >
              {t.copyJson}
            </button>
            <button
              type="button"
              className="btn-studio"
              onClick={() =>
                onDownloadFile(
                  "aether-semantic-endpointing-v3.json",
                  policyJson,
                  "application/json"
                )
              }
            >
              {t.exportJson}
            </button>
          </div>
        </div>
        <pre className="code-export-box">{policyJson}</pre>
      </div>

      {copyFeedback && (
        <div className="hud-badge badge-emerald" style={{ alignSelf: "flex-end" }}>
          {copyFeedback}
        </div>
      )}
    </>
  );
};

export default SemanticEndpointingPanel;
