import React from "react";
import type { BargeInResponse } from "../engines/duplexEngine";
import type { StudioTranslations } from "../i18n/translations";

interface FadeEnvelopeSvgProps {
  bargeIn: BargeInResponse;
  t: StudioTranslations;
}

export const FadeEnvelopeSvg: React.FC<FadeEnvelopeSvgProps> = ({ bargeIn, t }) => {
  const viewW = 460;
  const viewH = 196;
  const padLeft = 46;
  const padRight = 22;
  const padTop = 20;
  const padBottom = 38;
  const chartW = viewW - padLeft - padRight;
  const chartH = viewH - padTop - padBottom;

  const totalWindowMs = bargeIn.vad_detection_ms + bargeIn.buffer_flush_ms + bargeIn.fade_out_ramp_ms;
  const xOf = (ms: number) =>
    padLeft + (Math.min(totalWindowMs, Math.max(0, ms)) / Math.max(1, totalWindowMs)) * chartW;
  const yOf = (gain: number) => padTop + chartH - Math.min(1, Math.max(0, gain)) * chartH;

  const fadeStartMs = bargeIn.vad_detection_ms + bargeIn.buffer_flush_ms;

  const curvePts: string[] = [
    `${xOf(0).toFixed(1)},${yOf(1).toFixed(1)}`,
    `${xOf(fadeStartMs).toFixed(1)},${yOf(1).toFixed(1)}`,
    ...bargeIn.fade_curve.map(
      (pt) => `${xOf(fadeStartMs + pt.t_ms).toFixed(1)},${yOf(pt.gain_linear).toFixed(1)}`
    ),
  ];

  const areaPath = [
    `M ${xOf(0).toFixed(1)} ${yOf(0).toFixed(1)}`,
    ...curvePts.map((p) => `L ${p}`),
    `L ${xOf(totalWindowMs).toFixed(1)} ${yOf(0).toFixed(1)} Z`,
  ].join(" ");

  const cutX = xOf(bargeIn.effective_cut_ms);
  const cutLabelRight = cutX <= viewW - padRight - 115;

  return (
    <div className="svg-panel">
      <div className="svg-panel-header">
        <div>
          <div className="panel-eyebrow">{t.fadeEyebrow}</div>
          <div className="panel-title">
            {bargeIn.vad_detection_ms.toFixed(0)}MS {t.fadeTitlePrefix}{" "}
            {bargeIn.fade_out_ramp_ms.toFixed(0)}MS {t.fadeTitleSuffix}
          </div>
        </div>
        <div
          className={`waterfall-delta-pill ${bargeIn.effective_cut_ms <= 120 ? "pill-ok" : "pill-warn"}`}
        >
          {t.cutBadgePrefix} {bargeIn.effective_cut_ms.toFixed(1)}MS
        </div>
      </div>

      <svg
        viewBox={`0 0 ${viewW} ${viewH}`}
        className="telemetry-svg"
        role="img"
        aria-label="Exponential barge-in fade-out envelope curve"
      >
        {/* Phase Backgrounds */}
        <rect
          x={xOf(0)}
          y={padTop}
          width={Math.max(1, xOf(bargeIn.vad_detection_ms) - xOf(0))}
          height={chartH}
          fill="#22D3EE"
          fillOpacity={0.08}
        />
        <rect
          x={xOf(bargeIn.vad_detection_ms)}
          y={padTop}
          width={Math.max(1, xOf(fadeStartMs) - xOf(bargeIn.vad_detection_ms))}
          height={chartH}
          fill="#F43F5E"
          fillOpacity={0.11}
        />

        {/* Grid lines */}
        {[0, 0.25, 0.5, 1.0].map((g) => (
          <g key={`g-${g}`}>
            <line x1={padLeft} y1={yOf(g)} x2={viewW - padRight} y2={yOf(g)} stroke="#1F2028" strokeWidth={1} />
            <text
              x={padLeft - 6}
              y={yOf(g) + 3.5}
              textAnchor="end"
              fill="#71717A"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
            >
              {(g * 100).toFixed(0)}%
            </text>
          </g>
        ))}

        {/* Envelope Fill & Line */}
        <path d={areaPath} fill="#FBBF24" fillOpacity={0.16} />
        <polyline points={curvePts.join(" ")} fill="none" stroke="#FBBF24" strokeWidth={2.2} />

        {/* Effective -12dB Cut Marker */}
        <line
          x1={cutX}
          y1={padTop}
          x2={cutX}
          y2={padTop + chartH}
          stroke="#F43F5E"
          strokeWidth={1.5}
          strokeDasharray="3 2"
        />
        <text
          x={cutLabelRight ? cutX + 5 : cutX - 5}
          y={padTop + 12}
          textAnchor={cutLabelRight ? "start" : "end"}
          fill="#F43F5E"
          fontSize="9"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          -12dB CUT ({bargeIn.effective_cut_ms.toFixed(0)}ms)
        </text>

        {/* Phase Indicator Bar & Uniform Baseline Legend */}
        <rect
          x={xOf(0)}
          y={padTop + chartH + 4}
          width={Math.max(2, xOf(bargeIn.vad_detection_ms) - xOf(0))}
          height={3}
          fill="#22D3EE"
        />
        <rect
          x={xOf(bargeIn.vad_detection_ms)}
          y={padTop + chartH + 4}
          width={Math.max(2, xOf(fadeStartMs) - xOf(bargeIn.vad_detection_ms))}
          height={3}
          fill="#F43F5E"
        />
        <rect
          x={xOf(fadeStartMs)}
          y={padTop + chartH + 4}
          width={Math.max(2, xOf(totalWindowMs) - xOf(fadeStartMs))}
          height={3}
          fill="#FBBF24"
        />

        <g transform={`translate(${padLeft}, ${padTop + chartH + 22})`}>
          <rect x={0} y={-7} width={8} height={7} fill="#22D3EE" rx={1} />
          <text x={12} y={0} fill="#22D3EE" fontSize="8.8" fontFamily="JetBrains Mono, monospace">
            VAD {bargeIn.vad_detection_ms.toFixed(0)}ms
          </text>
          <rect x={112} y={-7} width={8} height={7} fill="#F43F5E" rx={1} />
          <text x={124} y={0} fill="#F43F5E" fontSize="8.8" fontFamily="JetBrains Mono, monospace">
            FLUSH {bargeIn.buffer_flush_ms.toFixed(0)}ms
          </text>
          <rect x={236} y={-7} width={8} height={7} fill="#FBBF24" rx={1} />
          <text x={248} y={0} fill="#FBBF24" fontSize="8.8" fontFamily="JetBrains Mono, monospace">
            EXP RAMP {bargeIn.fade_out_ramp_ms.toFixed(0)}ms
          </text>
        </g>
      </svg>
    </div>
  );
};

export default FadeEnvelopeSvg;
