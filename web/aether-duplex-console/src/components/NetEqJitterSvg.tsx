import React from "react";
import type { BargeInResponse, JitterSimResponse, PacketStatus } from "../engines/duplexEngine";

interface NetEqJitterChartSvgProps {
  jitter: JitterSimResponse;
}

const STATUS_COLOR: Record<PacketStatus, string> = {
  DELIVERED: "#22D3EE",
  FEC_RECOVERED: "#10B981",
  PLC_CONCEALED: "#FBBF24",
  LATE_UNDERRUN: "#F43F5E",
};

export const NetEqJitterChartSvg: React.FC<NetEqJitterChartSvgProps> = ({ jitter }) => {
  const viewW = 760;
  const viewH = 248;
  const padLeft = 54;
  const padRight = 24;
  const padTop = 26;
  const padBottom = 46;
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
          <div className="panel-eyebrow">WEBRTC NETEQ 40-FRAME RTP TELEMETRY TRACE</div>
          <div className="panel-title">ARRIVAL JITTER DISTRIBUTION VS ADAPTIVE TARGET PLAYOUT DEPTH</div>
        </div>
        <div className="waterfall-delta-pill">
          TARGET {jitter.target_buffer_ms.toFixed(1)}MS ({jitter.buffer_frames} FRAMES)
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
          y={targetY - 6}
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

        {/* X Axis Sequence Labels */}
        {[0, 9, 19, 29, 39].map((idx) => (
          <text
            key={`xt-${idx}`}
            x={xOf(idx)}
            y={padTop + chartH + 15}
            textAnchor="middle"
            fill="#71717A"
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
          >
            #{1000 + idx} ({idx * 20}ms)
          </text>
        ))}

        {/* Legend & Frame Status Counts */}
        <g transform={`translate(${padLeft}, ${viewH - 10})`}>
          {(["DELIVERED", "FEC_RECOVERED", "PLC_CONCEALED", "LATE_UNDERRUN"] as PacketStatus[]).map(
            (st, idx) => (
              <g key={st} transform={`translate(${idx * 165}, 0)`}>
                <rect x={0} y={-8} width={10} height={8} fill={STATUS_COLOR[st]} rx={1} />
                <text x={14} y={0} fill="#A1A1AA" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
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
}

export const FadeEnvelopeSvg: React.FC<FadeEnvelopeSvgProps> = ({ bargeIn }) => {
  const viewW = 460;
  const viewH = 192;
  const padLeft = 46;
  const padRight = 22;
  const padTop = 20;
  const padBottom = 36;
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

  return (
    <div className="svg-panel">
      <div className="svg-panel-header">
        <div>
          <div className="panel-eyebrow">BARGE-IN GAIN ATTENUATION ENVELOPE</div>
          <div className="panel-title">50MS VAD ONSET + FLUSH + {bargeIn.fade_out_ramp_ms.toFixed(0)}MS EXP RAMP</div>
        </div>
        <div className={`waterfall-delta-pill ${bargeIn.effective_cut_ms <= 120 ? "pill-ok" : "pill-warn"}`}>
          CUT {bargeIn.effective_cut_ms.toFixed(1)}MS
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
          x={Math.min(viewW - padRight - 2, cutX + 5)}
          y={padTop + 12}
          fill="#F43F5E"
          fontSize="9"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          -12dB CUT ({bargeIn.effective_cut_ms.toFixed(0)}ms)
        </text>

        {/* Phase Annotations */}
        <text x={xOf(bargeIn.vad_detection_ms * 0.5)} y={padTop + chartH + 14} textAnchor="middle" fill="#22D3EE" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
          VAD {bargeIn.vad_detection_ms.toFixed(0)}ms
        </text>
        <text x={xOf(bargeIn.vad_detection_ms + bargeIn.buffer_flush_ms * 0.5)} y={padTop + chartH + 26} textAnchor="middle" fill="#F43F5E" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
          FLUSH {bargeIn.buffer_flush_ms.toFixed(0)}ms
        </text>
        <text x={xOf(fadeStartMs + bargeIn.fade_out_ramp_ms * 0.5)} y={padTop + chartH + 14} textAnchor="middle" fill="#FBBF24" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
          EXP RAMP {bargeIn.fade_out_ramp_ms.toFixed(0)}ms
        </text>
      </svg>
    </div>
  );
};
