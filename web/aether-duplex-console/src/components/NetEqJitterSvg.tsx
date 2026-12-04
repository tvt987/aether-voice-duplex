import React from "react";
import type { JitterSimResponse, PacketStatus } from "../engines/duplexEngine";
import type { StudioTranslations } from "../i18n/translations";

export { FadeEnvelopeSvg } from "./FadeEnvelopeSvg";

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

  const depthPolyline = jitter.timeline
    .map((f, idx) => `${xOf(idx).toFixed(1)},${yOf(f.buffer_depth_ms).toFixed(1)}`)
    .join(" ");
  const targetY = yOf(jitter.target_buffer_ms);
  const barW = Math.max(6, chartW / jitter.timeline.length - 4);

  const yTicks = [0, Math.round(maxY * 0.25), Math.round(maxY * 0.5), Math.round(maxY * 0.75), maxY];

  const counts = jitter.timeline.reduce(
    (acc, f) => {
      acc[f.status] += 1;
      return acc;
    },
    { DELIVERED: 0, FEC_RECOVERED: 0, PLC_CONCEALED: 0, LATE_UNDERRUN: 0 } as Record<
      PacketStatus,
      number
    >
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

        <polyline
          points={depthPolyline}
          fill="none"
          stroke="#10B981"
          strokeWidth={2.2}
          strokeLinejoin="round"
        />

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

export default NetEqJitterChartSvg;
