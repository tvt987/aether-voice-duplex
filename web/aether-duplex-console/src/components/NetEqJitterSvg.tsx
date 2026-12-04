import React from "react";
import type { BargeInResponse, JitterSimResponse, PacketStatus } from "../engines/duplexEngine";
import type { StudioTranslations } from "../i18n/translations";

interface NetEqJitterChartSvgProps {
  jitter: JitterSimResponse;
  t: StudioTranslations;
}

const STATUS_COLOR: Record<PacketStatus, string> = {
  DELIVERED: "#22D3EE",
  FEC_RECOVERED: "#10B981",
  PLC_CONCEALED: "#FBBF24",
  LATE_UNDERRUN: "#F43F5E",
};

export const NetEqJitterChartSvg: React.FC<NetEqJitterChartSvgProps> = ({ jitter, t }) => {
  const viewW = 760;
  const viewH = 252;
  const padLeft = 56;
  const padRight = 32;
  const padTop = 26;
  const padBottom = 50;
  const chartW = viewW - padLeft - padRight;
  const chartH = viewH - padTop - padBottom;

  const maxPeak = Math.max(
    120,
    jitter.target_buffer_ms * 1.25,
    ...jitter.timeline.map((f) => Math.max(f.arrival_jitter_ms, f.buffer_depth_ms))
  );
  const maxY = Math.ceil(maxPeak / 20) * 20;

  const xOf = (idx: number) => padLeft + ((idx + 0.5) / jitter.timeline.length) * chartW;
  const yOf = (ms: number) => padTop + chartH - (Math.min(maxY, Math.max(0, ms)) / maxY) * chartH;

  const depthPolyline = jitter.timeline.map((f, idx) => `${xOf(idx).toFixed(1)},${yOf(f.buffer_depth_ms).toFixed(1)}`).join(" ");
  const targetY = yOf(jitter.target_buffer_ms);
  const barW = Math.max(6, chartW / jitter.timeline.length - 4);

  const yTicks = [0, Math.round(maxY * 0.25), Math.round(maxY * 0.5), Math.round(maxY * 0.75), maxY];

  const counts = jitter.timeline.reduce(
    (acc, f) => {
      acc[f.status] += 1;
      return acc;
    },
    { DELIVERED: 0, FEC_RECOVERED: 0, PLC_CONCEALED: 0, LATE_UNDERRUN: 0 } as Record<PacketStatus, number>
  );

  return (
    <div className="svg-panel">
      <div className="svg-panel-header">
        <div>
          <div className="panel-eyebrow">{t.neteqChartEyebrow}</div>
          <div className="panel-title">{t.neteqChartTitle}</div>
        </div>
        <div className="waterfall-delta-pill">
          {t.neteqTargetBadge} {jitter.target_buffer_ms.toFixed(1)}MS ({jitter.buffer_frames}{" "}
          {t.neteqFramesUnit})
        </div>
      </div>

      <svg
        viewBox={`0 0 ${viewW} ${viewH}`}
        className="telemetry-svg"
        role="img"
        aria-label="WebRTC NetEQ 40-frame jitter buffer trace with Opus FEC and PLC status"
      >
        {/* Horizontal Y Grid */}
        {yTicks.map((tick) => {
          const y = yOf(tick);
          return (
            <g key={`yt-${tick}`}>
              <line x1={padLeft} y1={y} x2={viewW - padRight} y2={y} stroke="#1F2028" strokeWidth={1} />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                fill="#71717A"
                fontSize="9.5"
                fontFamily="JetBrains Mono, monospace"
              >
                {tick}ms
              </text>
            </g>
          );
        })}

        {/* Packet Arrival Jitter Bars */}
        {jitter.timeline.map((frame, idx) => {
          const cx = xOf(idx);
          const barTop = yOf(frame.arrival_jitter_ms);
          const barHeight = Math.max(2, padTop + chartH - barTop);
          const fill = STATUS_COLOR[frame.status];
          return (
            <rect
              key={frame.seq}
              x={cx - barW / 2}
              y={barTop}
              width={barW}
              height={barHeight}
              fill={fill}
              fillOpacity={frame.status === "DELIVERED" ? 0.45 : 0.92}
              rx={1}
            >
              <title>
                {`RTP #${frame.seq} (${frame.timestamp_ms}ms): Jitter ${frame.arrival_jitter_ms}ms | Buffer ${frame.buffer_depth_ms}ms | ${frame.status}`}
              </title>
            </rect>
          );
        })}

        {/* Target Playout Buffer Ceiling */}
        <line
          x1={padLeft}
          y1={targetY}
          x2={viewW - padRight}
          y2={targetY}
          stroke="#FBBF24"
          strokeWidth={1.3}
          strokeDasharray="5 4"
        />
        <text
          x={viewW - padRight - 4}
          y={Math.max(padTop + 10, targetY - 6)}
          textAnchor="end"
          fill="#FBBF24"
          fontSize="9.5"
          fontWeight="600"
          fontFamily="JetBrains Mono, monospace"
        >
          NETEQ TARGET {jitter.target_buffer_ms.toFixed(1)}ms
        </text>

        {/* Running Adaptive Buffer Depth Curve */}
        <polyline
          points={depthPolyline}
          fill="none"
          stroke="#10B981"
          strokeWidth={2.2}
          strokeLinejoin="round"
        />

        {/* X Axis Sequence Labels (edge-aligned so #1000 and #1039 never clip) */}
        {[0, 9, 19, 29, 39].map((idx) => (
          <text
            key={`xt-${idx}`}
            x={idx === 0 ? padLeft : idx === 39 ? viewW - padRight : xOf(idx)}
            y={padTop + chartH + 16}
            textAnchor={idx === 0 ? "start" : idx === 39 ? "end" : "middle"}
            fill="#71717A"
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
          >
            #{1000 + idx} ({idx * 20}ms)
          </text>
        ))}

        {/* Legend & Frame Status Counts */}
        <g transform={`translate(${padLeft}, ${viewH - 11})`}>
          {(["DELIVERED", "FEC_RECOVERED", "PLC_CONCEALED", "LATE_UNDERRUN"] as PacketStatus[]).map(
            (st, idx) => (
              <g key={st} transform={`translate(${idx * 164}, 0)`}>
                <rect x={0} y={-8} width={10} height={8} fill={STATUS_COLOR[st]} rx={1} />
                <text x={14} y={0} fill="#A1A1AA" fontSize="9.2" fontFamily="JetBrains Mono, monospace">
                  {st.replace("_", " ")} ({counts[st]})
                </text>
              </g>
            )
          )}
        </g>
      </svg>
    </div>
  );
};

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
  const xOf = (ms: number) => padLeft + (Math.min(totalWindowMs, Math.max(0, ms)) / Math.max(1, totalWindowMs)) * chartW;
  const yOf = (gain: number) => padTop + chartH - Math.min(1, Math.max(0, gain)) * chartH;

  const fadeStartMs = bargeIn.vad_detection_ms + bargeIn.buffer_flush_ms;

  const curvePts: string[] = [
    `${xOf(0).toFixed(1)},${yOf(1).toFixed(1)}`,
    `${xOf(fadeStartMs).toFixed(1)},${yOf(1).toFixed(1)}`,
    ...bargeIn.fade_curve.map((pt) => `${xOf(fadeStartMs + pt.t_ms).toFixed(1)},${yOf(pt.gain_linear).toFixed(1)}`),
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
        <div className={`waterfall-delta-pill ${bargeIn.effective_cut_ms <= 120 ? "pill-ok" : "pill-warn"}`}>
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
