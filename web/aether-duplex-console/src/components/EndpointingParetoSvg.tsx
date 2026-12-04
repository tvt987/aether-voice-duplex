import React from "react";
import type { SemanticEndpointingResponse } from "../engines/duplexEngine";
import type { StudioTranslations } from "../i18n/translations";

interface EndpointingParetoSvgProps {
  endpointing: SemanticEndpointingResponse;
  t: StudioTranslations;
  onSelectFixedVadMs: (ms: number) => void;
  onSelectEoqThreshold: (threshold: number) => void;
}

export const EndpointingParetoSvg: React.FC<EndpointingParetoSvgProps> = ({
  endpointing,
  t,
  onSelectFixedVadMs,
  onSelectEoqThreshold,
}) => {
  const viewW = 760;
  const viewH = 292;
  const padLeft = 60;
  const padRight = 30;
  const padTop = 26;
  const padBottom = 56;
  const chartW = viewW - padLeft - padRight;
  const chartH = viewH - padTop - padBottom;

  const minX = 120;
  const maxX = Math.max(
    1400,
    Math.ceil(
      Math.max(
        endpointing.fixed_vad.turn_latency_ms,
        ...endpointing.fixed_vad_curve.map((p) => p.turn_latency_ms)
      ) / 100
    ) * 100
  );
  const maxY = Math.max(
    60,
    Math.ceil(
      Math.max(
        endpointing.fixed_vad.false_cutoff_pct,
        ...endpointing.fixed_vad_curve.map((p) => p.false_cutoff_pct)
      ) / 10
    ) * 10
  );

  const xOf = (ms: number) =>
    padLeft + (Math.min(maxX, Math.max(minX, ms)) - minX) / Math.max(1, maxX - minX) * chartW;
  const yOf = (pct: number) =>
    padTop + chartH - (Math.min(maxY, Math.max(0, pct)) / Math.max(1, maxY)) * chartH;

  const xTicks = [200, 400, 600, 800, 1000, 1200, maxX].filter(
    (v, idx, arr) => v >= minX && v <= maxX && arr.indexOf(v) === idx
  );
  const yTicks = [0, 10, 20, 30, 40, 50, maxY].filter(
    (v, idx, arr) => v <= maxY && arr.indexOf(v) === idx && (v === maxY || maxY - v >= 8)
  );

  const fixedPoly = endpointing.fixed_vad_curve
    .map((p) => `${xOf(p.turn_latency_ms).toFixed(1)},${yOf(p.false_cutoff_pct).toFixed(1)}`)
    .join(" ");
  const semPoly = endpointing.semantic_eoq_curve
    .map((p) => `${xOf(p.turn_latency_ms).toFixed(1)},${yOf(p.false_cutoff_pct).toFixed(1)}`)
    .join(" ");

  const semX = xOf(endpointing.semantic_eoq.turn_latency_ms);
  const semY = yOf(endpointing.semantic_eoq.false_cutoff_pct);
  const fixX = xOf(endpointing.fixed_vad.turn_latency_ms);
  const fixY = yOf(endpointing.fixed_vad.false_cutoff_pct);
  const aggX = xOf(endpointing.fixed_vad.aggressive_250ms_latency_ms);
  const aggY = yOf(endpointing.fixed_vad.aggressive_250ms_cutoff_pct);
  const consX = xOf(endpointing.fixed_vad.conservative_900ms_latency_ms);
  const consY = yOf(endpointing.fixed_vad.conservative_900ms_cutoff_pct);

  // Target Pareto Zone box (<= 300ms latency & <= 3.5% false cutoffs, rendered slightly taller for visibility)
  const zoneX0 = xOf(minX);
  const zoneX1 = xOf(320);
  const zoneYTop = yOf(5.0);
  const zoneYBot = yOf(0);

  return (
    <div className="svg-panel">
      <div className="svg-panel-header">
        <div>
          <div className="panel-eyebrow">{t.paretoChartEyebrow}</div>
          <div className="panel-title">{t.paretoChartTitle}</div>
        </div>
        <div
          className={`waterfall-delta-pill ${
            endpointing.semantic_eoq.meets_target_pareto_zone ? "pill-ok" : "pill-warn"
          }`}
        >
          EOQ {endpointing.semantic_eoq.turn_latency_ms.toFixed(0)}MS //{" "}
          {endpointing.semantic_eoq.false_cutoff_pct.toFixed(2)}% CUTS
        </div>
      </div>

      <svg
        viewBox={`0 0 ${viewW} ${viewH}`}
        className="telemetry-svg"
        role="img"
        aria-label="Pareto frontier comparing Naive Fixed-Silence VAD against Neural Semantic Turn-Taking Endpointing"
      >
        {/* Grid lines */}
        {yTicks.map((tick) => {
          const y = yOf(tick);
          return (
            <g key={`py-${tick}`}>
              <line x1={padLeft} y1={y} x2={viewW - padRight} y2={y} stroke="#1F2028" strokeWidth={1} />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                fill="#71717A"
                fontSize="9.2"
                fontFamily="JetBrains Mono, monospace"
              >
                {tick}%
              </text>
            </g>
          );
        })}

        {xTicks.map((tick, idx) => {
          const x = xOf(tick);
          return (
            <g key={`px-${tick}`}>
              <line x1={x} y1={padTop} x2={x} y2={padTop + chartH} stroke="#1F2028" strokeWidth={1} />
              <text
                x={x}
                y={padTop + chartH + 15}
                textAnchor={idx === xTicks.length - 1 ? "end" : "middle"}
                fill="#71717A"
                fontSize="9.2"
                fontFamily="JetBrains Mono, monospace"
              >
                {tick}ms
              </text>
            </g>
          );
        })}

        {/* Axis Titles */}
        <text
          x={padLeft + chartW / 2}
          y={padTop + chartH + 30}
          textAnchor="middle"
          fill="#A1A1AA"
          fontSize="9"
          fontFamily="JetBrains Mono, monospace"
        >
          {t.paretoXAxisLabel}
        </text>
        <text
          x={14}
          y={padTop + chartH / 2}
          textAnchor="middle"
          fill="#A1A1AA"
          fontSize="9"
          fontFamily="JetBrains Mono, monospace"
          transform={`rotate(-90, 14, ${padTop + chartH / 2})`}
        >
          {t.paretoYAxisLabel}
        </text>

        {/* Emerald Target Pareto Zone */}
        <rect
          x={zoneX0}
          y={zoneYTop}
          width={Math.max(4, zoneX1 - zoneX0)}
          height={Math.max(4, zoneYBot - zoneYTop)}
          fill="#10B981"
          fillOpacity={0.14}
          stroke="#10B981"
          strokeWidth={1}
          strokeDasharray="3 2"
        />
        <line
          x1={zoneX0 + 18}
          y1={zoneYTop - 16}
          x2={zoneX0 + 18}
          y2={zoneYTop}
          stroke="#10B981"
          strokeWidth={1}
          strokeDasharray="2 2"
        />
        <text
          x={zoneX0 + 4}
          y={zoneYTop - 20}
          fill="#10B981"
          fontSize="8.8"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          {t.paretoTargetZoneLabel}
        </text>

        {/* Naive Fixed-Silence VAD Curve */}
        <polyline
          points={fixedPoly}
          fill="none"
          stroke="#FBBF24"
          strokeWidth={2.2}
          strokeLinejoin="round"
        />
        {endpointing.fixed_vad_curve.map((pt) => (
          <circle
            key={`fv-${pt.param_label}`}
            cx={xOf(pt.turn_latency_ms)}
            cy={yOf(pt.false_cutoff_pct)}
            r={3.5}
            fill="#FBBF24"
            stroke="#09090B"
            strokeWidth={1}
            style={{ cursor: "pointer" }}
            onClick={() => onSelectFixedVadMs(pt.param_value)}
          >
            <title>{`Fixed VAD ${pt.param_label}: ${pt.turn_latency_ms}ms latency, ${pt.false_cutoff_pct}% cut-offs`}</title>
          </circle>
        ))}

        {/* Neural Semantic EOQ Frontier Curve */}
        <polyline
          points={semPoly}
          fill="none"
          stroke="#22D3EE"
          strokeWidth={2.4}
          strokeLinejoin="round"
        />
        {endpointing.semantic_eoq_curve.map((pt) => (
          <circle
            key={`se-${pt.param_label}`}
            cx={xOf(pt.turn_latency_ms)}
            cy={yOf(pt.false_cutoff_pct)}
            r={3.5}
            fill="#22D3EE"
            stroke="#09090B"
            strokeWidth={1}
            style={{ cursor: "pointer" }}
            onClick={() => onSelectEoqThreshold(pt.param_value)}
          >
            <title>{`Semantic EOQ ${pt.param_label}: ${pt.turn_latency_ms}ms latency, ${pt.false_cutoff_pct}% cut-offs`}</title>
          </circle>
        ))}

        {/* Reference Callout: 250ms Aggressive Fixed VAD */}
        <line
          x1={semX}
          y1={semY}
          x2={aggX}
          y2={aggY}
          stroke="#F43F5E"
          strokeWidth={1.1}
          strokeDasharray="3 3"
        />
        <text
          x={aggX + 8}
          y={Math.max(padTop + 12, aggY - 4)}
          fill="#FBBF24"
          fontSize="9"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          FIXED 250ms ({endpointing.fixed_vad.aggressive_250ms_cutoff_pct.toFixed(1)}% CUTS)
        </text>

        {/* Reference Callout: 900ms Conservative Fixed VAD */}
        <line
          x1={consX}
          y1={consY - 22}
          x2={consX}
          y2={consY - 4}
          stroke="#FBBF24"
          strokeWidth={1}
          strokeDasharray="2 2"
        />
        <text
          x={Math.min(viewW - padRight - 4, consX + 4)}
          y={consY - 26}
          textAnchor="end"
          fill="#FBBF24"
          fontSize="9"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          FIXED 900ms ({endpointing.fixed_vad.conservative_900ms_latency_ms.toFixed(0)}ms DEAD AIR)
        </text>

        {/* Active Fixed VAD Operating Point */}
        <circle cx={fixX} cy={fixY} r={6} fill="none" stroke="#F43F5E" strokeWidth={2} />

        {/* Active Semantic EOQ Operating Point */}
        <circle cx={semX} cy={semY} r={6.5} fill="#10B981" stroke="#F4F4F5" strokeWidth={1.8} />
        <line
          x1={semX + 7}
          y1={semY}
          x2={Math.max(zoneX1 + 10, semX + 18)}
          y2={semY}
          stroke="#10B981"
          strokeWidth={1}
        />
        <text
          x={Math.max(zoneX1 + 14, semX + 22)}
          y={semY + 3.5}
          fill="#10B981"
          fontSize="9.3"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          SEMANTIC EOQ ({endpointing.semantic_eoq.turn_latency_ms.toFixed(0)}ms /{" "}
          {endpointing.semantic_eoq.false_cutoff_pct.toFixed(2)}%)
        </text>

        {/* Legend Row */}
        <g transform={`translate(${padLeft}, ${viewH - 10})`}>
          <rect x={0} y={-8} width={10} height={8} fill="#FBBF24" rx={1} />
          <text x={14} y={0} fill="#A1A1AA" fontSize="9.2" fontFamily="JetBrains Mono, monospace">
            NAIVE FIXED-SILENCE VAD
          </text>
          <rect x={198} y={-8} width={10} height={8} fill="#22D3EE" rx={1} />
          <text x={212} y={0} fill="#A1A1AA" fontSize="9.2" fontFamily="JetBrains Mono, monospace">
            NEURAL SEMANTIC EOQ
          </text>
          <circle cx={386} cy={-4} r={4.5} fill="#10B981" stroke="#F4F4F5" strokeWidth={1} />
          <text x={396} y={0} fill="#A1A1AA" fontSize="9.2" fontFamily="JetBrains Mono, monospace">
            ACTIVE EOQ
          </text>
          <circle cx={492} cy={-4} r={4.5} fill="none" stroke="#F43F5E" strokeWidth={1.6} />
          <text x={502} y={0} fill="#A1A1AA" fontSize="9.2" fontFamily="JetBrains Mono, monospace">
            ACTIVE FIXED VAD
          </text>
        </g>
      </svg>
    </div>
  );
};

export default EndpointingParetoSvg;
