import React from "react";
import type { LatencyCategory, LatencyWaterfallResponse, PipelineWaterfallSummary } from "../engines/duplexEngine";
import type { StudioTranslations } from "../i18n/translations";

interface LatencyWaterfallSvgProps {
  waterfall: LatencyWaterfallResponse;
  t: StudioTranslations;
}

const STAGE_COLOR: Record<LatencyCategory, string> = {
  vad: "#22D3EE",
  asr: "#38BDF8",
  llm: "#FBBF24",
  tts: "#FB923C",
  s2s_model: "#10B981",
  webrtc: "#A78BFA",
};

const STAGE_SHORT: Record<LatencyCategory, string> = {
  vad: "VAD",
  asr: "ASR",
  llm: "LLM TTFT",
  tts: "TTS",
  s2s_model: "S2S CORE",
  webrtc: "NETEQ",
};

export const LatencyWaterfallSvg: React.FC<LatencyWaterfallSvgProps> = ({ waterfall, t }) => {
  const nativePipe: PipelineWaterfallSummary =
    waterfall.active.mode === "native_s2s" ? waterfall.active : waterfall.comparison;
  const cascadedPipe: PipelineWaterfallSummary =
    waterfall.active.mode === "cascaded" ? waterfall.active : waterfall.comparison;

  const maxMs = Math.max(1300, Math.ceil((cascadedPipe.p95_e2e_ms * 1.08) / 100) * 100);
  const viewW = 760;
  const viewH = 232;
  const padLeft = 176;
  const padRight = 94;
  const chartW = viewW - padLeft - padRight;

  const xOf = (ms: number) => padLeft + Math.min(1, Math.max(0, ms / maxMs)) * chartW;
  const ticks = [0, 250, 500, 650, 1000, maxMs].filter(
    (v, idx, arr) => v <= maxMs && arr.indexOf(v) === idx && (v === 650 || v === 0 || v === maxMs || Math.abs(v - maxMs) >= 120)
  );
  const slaX = xOf(650);

  const renderTrack = (pipe: PipelineWaterfallSummary, y: number, title: string, isActive: boolean) => {
    const barH = 30;
    const p95X = xOf(pipe.p95_e2e_ms);
    const p50X = xOf(pipe.p50_e2e_ms);
    const labelFitsRight = p95X + 86 <= viewW - 6;

    return (
      <g key={pipe.mode}>
        <text
          x={10}
          y={y + 13}
          fill={isActive ? "#F4F4F5" : "#A1A1AA"}
          fontSize="10.5"
          fontWeight={isActive ? "700" : "500"}
          fontFamily="JetBrains Mono, monospace"
        >
          {title}
        </text>
        <text
          x={10}
          y={y + 28}
          fill={pipe.mode === "native_s2s" ? "#10B981" : "#FBBF24"}
          fontSize="9.8"
          fontFamily="JetBrains Mono, monospace"
        >
          P50 {pipe.p50_e2e_ms.toFixed(0)}ms | MOS {pipe.mos_score.toFixed(2)}
        </text>

        {/* Track Background */}
        <rect
          x={padLeft}
          y={y}
          width={chartW}
          height={barH}
          fill="#121318"
          stroke={isActive ? "#3F3F46" : "#27272A"}
          strokeWidth={1}
          rx={2}
        />

        {/* Latency Stages */}
        {pipe.stages.map((st) => {
          const sx = xOf(st.start_ms);
          const sw = Math.max(3, xOf(st.end_ms) - sx);
          const color = STAGE_COLOR[st.category];
          return (
            <g key={`${pipe.mode}-${st.key}`}>
              <rect
                x={sx}
                y={y + 2}
                width={sw}
                height={barH - 4}
                fill={color}
                fillOpacity={isActive ? 0.88 : 0.42}
                stroke="#09090B"
                strokeWidth={1}
                rx={1}
              >
                <title>
                  {`${st.label}: ${st.duration_ms.toFixed(1)}ms (${st.start_ms.toFixed(0)}-${st.end_ms.toFixed(0)}ms)`}
                </title>
              </rect>
              {sw >= 48 && (
                <text
                  x={sx + sw / 2}
                  y={y + 19}
                  textAnchor="middle"
                  fill="#09090B"
                  fontSize="9"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {STAGE_SHORT[st.category]} {st.duration_ms.toFixed(0)}
                </text>
              )}
            </g>
          );
        })}

        {/* P50 -> P95 Tail Whisker */}
        <line
          x1={p50X}
          y1={y + barH / 2}
          x2={p95X}
          y2={y + barH / 2}
          stroke="#F4F4F5"
          strokeWidth={1.4}
          strokeDasharray="3 2"
        />
        <line x1={p95X} y1={y + 6} x2={p95X} y2={y + barH - 6} stroke="#F4F4F5" strokeWidth={1.8} />
        <text
          x={labelFitsRight ? p95X + 6 : viewW - 8}
          y={labelFitsRight ? y + 19 : y - 5}
          textAnchor={labelFitsRight ? "start" : "end"}
          fill={pipe.p95_e2e_ms <= 650 ? "#10B981" : "#F43F5E"}
          fontSize="10"
          fontWeight="600"
          fontFamily="JetBrains Mono, monospace"
        >
          P95 {pipe.p95_e2e_ms.toFixed(0)}ms
        </text>
      </g>
    );
  };

  return (
    <div className="svg-panel">
      <div className="svg-panel-header">
        <div>
          <div className="panel-eyebrow">{t.waterfallEyebrow}</div>
          <div className="panel-title">{t.waterfallTitle}</div>
        </div>
        <div className="waterfall-delta-pill">
          {t.waterfallDeltaPrefix} -{waterfall.p50_delta_ms.toFixed(0)}MS ({waterfall.speedup_ratio.toFixed(2)}X{" "}
          {t.waterfallFasterSuffix})
        </div>
      </div>

      <svg
        viewBox={`0 0 ${viewW} ${viewH}`}
        className="telemetry-svg"
        role="img"
        aria-label="End-to-End Mouth-to-Ear Latency Waterfall comparing Native S2S and Cascaded pipeline"
      >
        {/* Grid lines */}
        {ticks.map((tick) => {
          const x = xOf(tick);
          const isSla = tick === 650;
          return (
            <g key={`tick-${tick}`}>
              <line
                x1={x}
                y1={22}
                x2={x}
                y2={176}
                stroke={isSla ? "#F43F5E" : "#27272A"}
                strokeWidth={isSla ? 1.4 : 1}
                strokeDasharray={isSla ? "4 3" : undefined}
              />
              <text
                x={x}
                y={194}
                textAnchor={tick === maxMs ? "end" : "middle"}
                fill={isSla ? "#F43F5E" : "#71717A"}
                fontSize="9.5"
                fontWeight={isSla ? "700" : "500"}
                fontFamily="JetBrains Mono, monospace"
              >
                {isSla ? "650ms SLA" : `${tick}ms`}
              </text>
            </g>
          );
        })}

        {/* SLA Header Flag */}
        <text
          x={slaX}
          y={14}
          textAnchor="middle"
          fill="#F43F5E"
          fontSize="9"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          {t.waterfallSlaCeiling}
        </text>

        {renderTrack(nativePipe, 40, "NATIVE FULL-DUPLEX S2S", waterfall.active.mode === "native_s2s")}
        {renderTrack(cascadedPipe, 116, "CASCADED ASR-LLM-TTS", waterfall.active.mode === "cascaded")}

        {/* Legend Row */}
        <g transform={`translate(${padLeft}, 216)`}>
          {(["vad", "s2s_model", "asr", "llm", "tts", "webrtc"] as LatencyCategory[]).map((cat, idx) => (
            <g key={cat} transform={`translate(${idx * 86}, 0)`}>
              <rect x={0} y={-8} width={10} height={8} fill={STAGE_COLOR[cat]} rx={1} />
              <text x={14} y={0} fill="#A1A1AA" fontSize="9.2" fontFamily="JetBrains Mono, monospace">
                {STAGE_SHORT[cat]}
              </text>
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
};

export default LatencyWaterfallSvg;
