import React from "react";
import type { EdgeEconomicsResponse, EdgeRegionId } from "../engines/duplexEngine";
import type { StudioTranslations } from "../i18n/translations";

interface EdgeRttComparatorSvgProps {
  edge: EdgeEconomicsResponse;
  t: StudioTranslations;
  onSelectSfuRegion: (region: EdgeRegionId) => void;
}

export const EdgeRttComparatorSvg: React.FC<EdgeRttComparatorSvgProps> = ({
  edge,
  t,
  onSelectSfuRegion,
}) => {
  const viewW = 760;
  const viewH = 264;
  const padLeft = 176;
  const padRight = 92;
  const padTop = 28;
  const chartW = viewW - padLeft - padRight;

  const maxObserved = Math.max(
    180,
    ...edge.region_matrix.map((r) => r.total_edge_rtt_ms)
  );
  const maxMs = Math.ceil((maxObserved * 1.12) / 50) * 50;
  const xOf = (ms: number) => padLeft + (Math.min(maxMs, Math.max(0, ms)) / maxMs) * chartW;

  const ticks = [0, 50, 100, 150, 200, 250, 300, maxMs].filter(
    (v, i, arr) => v <= maxMs && arr.indexOf(v) === i && (v === 150 || v === 0 || v === maxMs || Math.abs(v - 150) >= 40)
  );
  const budgetX = xOf(150);

  return (
    <div className="svg-panel">
      <div className="svg-panel-header">
        <div>
          <div className="panel-eyebrow">{t.edgeRttChartEyebrow}</div>
          <div className="panel-title">{t.edgeRttChartTitle}</div>
        </div>
        <div
          className={`waterfall-delta-pill ${edge.meets_150ms_edge_budget ? "pill-ok" : "pill-warn"}`}
        >
          {edge.total_edge_rtt_ms.toFixed(0)}MS //{" "}
          {edge.meets_150ms_edge_budget ? t.edgeBudgetPass : t.edgeBudgetFail}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${viewW} ${viewH}`}
        className="telemetry-svg"
        role="img"
        aria-label="Global Edge SFU multi-region RTT breakdown with TURN relay and SIP transcode penalties"
      >
        {/* Grid ticks */}
        {ticks.map((tick) => {
          const x = xOf(tick);
          const isBudget = tick === 150;
          return (
            <g key={`rtt-tick-${tick}`}>
              <line
                x1={x}
                y1={padTop}
                x2={x}
                y2={212}
                stroke={isBudget ? "#F43F5E" : "#27272A"}
                strokeWidth={isBudget ? 1.4 : 1}
                strokeDasharray={isBudget ? "4 3" : undefined}
              />
              <text
                x={x}
                y={228}
                textAnchor={tick === maxMs ? "end" : "middle"}
                fill={isBudget ? "#F43F5E" : "#71717A"}
                fontSize="9.5"
                fontWeight={isBudget ? "700" : "500"}
                fontFamily="JetBrains Mono, monospace"
              >
                {isBudget ? "150ms SLA" : `${tick}ms`}
              </text>
            </g>
          );
        })}

        <text
          x={budgetX}
          y={18}
          textAnchor="middle"
          fill="#F43F5E"
          fontSize="9"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          150MS EDGE BUDGET
        </text>

        {/* 4 Region Stacked Tracks */}
        {edge.region_matrix.map((row, idx) => {
          const y = padTop + 10 + idx * 44;
          const barH = 26;
          const x0 = xOf(0);
          const wFiber = Math.max(2, xOf(row.base_backbone_rtt_ms) - x0);
          const xTurn = x0 + wFiber;
          const wTurn = Math.max(0, xOf(row.base_backbone_rtt_ms + row.turn_relay_overhead_ms) - xTurn);
          const xSip = xTurn + wTurn;
          const wSip = Math.max(0, xOf(row.total_edge_rtt_ms) - xSip);
          const endX = xOf(row.total_edge_rtt_ms);

          return (
            <g
              key={row.region_id}
              style={{ cursor: "pointer" }}
              onClick={() => onSelectSfuRegion(row.region_id)}
            >
              {/* Row Highlight */}
              <rect
                x={4}
                y={y - 4}
                width={viewW - 8}
                height={barH + 8}
                fill={row.is_active_sfu ? "rgba(34, 211, 238, 0.08)" : "transparent"}
                stroke={row.is_active_sfu ? "#22D3EE" : "transparent"}
                strokeWidth={1}
                rx={2}
              />

              {/* Left Region Label */}
              <text
                x={12}
                y={y + 11}
                fill={row.is_active_sfu ? "#F4F4F5" : "#A1A1AA"}
                fontSize="10.5"
                fontWeight={row.is_active_sfu ? "700" : "500"}
                fontFamily="JetBrains Mono, monospace"
              >
                {row.region_label}
              </text>
              <text
                x={12}
                y={y + 23}
                fill={row.is_optimal_rtt ? "#10B981" : "#71717A"}
                fontSize="9"
                fontFamily="JetBrains Mono, monospace"
              >
                {row.is_optimal_rtt ? "OPTIMAL POP" : "CROSS-HOP"} | MOS {row.effective_mos.toFixed(2)}
              </text>

              {/* Track Base */}
              <rect
                x={padLeft}
                y={y}
                width={chartW}
                height={barH}
                fill="#121318"
                stroke="#27272A"
                strokeWidth={1}
                rx={2}
              />

              {/* Backbone Fiber RTT */}
              <rect
                x={x0}
                y={y + 2}
                width={wFiber}
                height={barH - 4}
                fill="#22D3EE"
                fillOpacity={row.is_active_sfu ? 0.9 : 0.55}
                rx={1}
              >
                <title>{`Backbone RTT: ${row.base_backbone_rtt_ms}ms`}</title>
              </rect>
              {wFiber >= 44 && (
                <text
                  x={x0 + wFiber / 2}
                  y={y + 16.5}
                  textAnchor="middle"
                  fill="#09090B"
                  fontSize="9"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {row.base_backbone_rtt_ms.toFixed(0)}ms
                </text>
              )}

              {/* TURN Relay Overhead */}
              {wTurn > 1 && (
                <>
                  <rect
                    x={xTurn}
                    y={y + 2}
                    width={wTurn}
                    height={barH - 4}
                    fill="#FBBF24"
                    fillOpacity={row.is_active_sfu ? 0.92 : 0.6}
                    stroke="#09090B"
                    strokeWidth={0.8}
                    rx={1}
                  >
                    <title>{`TURN Relay Overhead: +${row.turn_relay_overhead_ms}ms`}</title>
                  </rect>
                  {wTurn >= 38 && (
                    <text
                      x={xTurn + wTurn / 2}
                      y={y + 16.5}
                      textAnchor="middle"
                      fill="#09090B"
                      fontSize="8.5"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      +{row.turn_relay_overhead_ms.toFixed(0)}
                    </text>
                  )}
                </>
              )}

              {/* SIP PSTN Transcode Penalty */}
              {wSip > 1 && (
                <>
                  <rect
                    x={xSip}
                    y={y + 2}
                    width={wSip}
                    height={barH - 4}
                    fill="#F43F5E"
                    fillOpacity={row.is_active_sfu ? 0.92 : 0.62}
                    stroke="#09090B"
                    strokeWidth={0.8}
                    rx={1}
                  >
                    <title>{`SIP PSTN Transcode Penalty: +${row.sip_transcode_penalty_ms}ms`}</title>
                  </rect>
                  {wSip >= 34 && (
                    <text
                      x={xSip + wSip / 2}
                      y={y + 16.5}
                      textAnchor="middle"
                      fill="#FFE4E6"
                      fontSize="8.5"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      +{row.sip_transcode_penalty_ms.toFixed(0)}
                    </text>
                  )}
                </>
              )}

              {/* Total RTT Callout */}
              <text
                x={Math.min(viewW - 10, endX + 7)}
                y={y + 16.5}
                fill={row.meets_150ms_edge_budget ? "#10B981" : "#F43F5E"}
                fontSize="10"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {row.total_edge_rtt_ms.toFixed(0)}ms
              </text>
            </g>
          );
        })}

        {/* Legend */}
        <g transform={`translate(${padLeft}, 250)`}>
          <rect x={0} y={-8} width={10} height={8} fill="#22D3EE" rx={1} />
          <text x={14} y={0} fill="#A1A1AA" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
            BACKBONE FIBER RTT
          </text>
          <rect x={160} y={-8} width={10} height={8} fill="#FBBF24" rx={1} />
          <text x={174} y={0} fill="#A1A1AA" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
            TURN RELAY (+28..65MS)
          </text>
          <rect x={346} y={-8} width={10} height={8} fill="#F43F5E" rx={1} />
          <text x={360} y={0} fill="#A1A1AA" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
            SIP PSTN TRANSCODE
          </text>
        </g>
      </svg>
    </div>
  );
};

interface UnitEconomicsComparatorSvgProps {
  edge: EdgeEconomicsResponse;
  t: StudioTranslations;
}

export const UnitEconomicsComparatorSvg: React.FC<UnitEconomicsComparatorSvgProps> = ({
  edge,
  t,
}) => {
  const viewW = 760;
  const viewH = 228;
  const padLeft = 176;
  const padRight = 104;
  const chartW = viewW - padLeft - padRight;

  const maxCost = Math.max(
    6.0,
    Math.ceil((edge.cascaded.total_cost_per_1k_min_usd * 1.15) / 2) * 2
  );
  const xOf = (usd: number) => padLeft + (Math.min(maxCost, Math.max(0, usd)) / maxCost) * chartW;
  const ticks = [0, maxCost * 0.25, maxCost * 0.5, maxCost * 0.75, maxCost];

  const rows = [
    {
      key: "native",
      title: "NATIVE FULL-DUPLEX S2S",
      sub: `${edge.native_s2s.gpus_required} GPUs | ${edge.native_s2s.sfu_vcpus_required} vCPU`,
      accent: "#10B981",
      econ: edge.native_s2s,
    },
    {
      key: "cascaded",
      title: "CASCADED WHISPER+LLM+TTS",
      sub: `${edge.cascaded.gpus_required} GPUs | ${edge.cascaded.sfu_vcpus_required} vCPU`,
      accent: "#FBBF24",
      econ: edge.cascaded,
    },
  ];

  return (
    <div className="svg-panel">
      <div className="svg-panel-header">
        <div>
          <div className="panel-eyebrow">{t.edgeCostChartEyebrow}</div>
          <div className="panel-title">{t.edgeCostChartTitle}</div>
        </div>
        <div className="waterfall-delta-pill pill-ok">
          {t.edgeUnitCostSavings} -${edge.savings_per_1k_min_usd.toFixed(2)} (-
          {edge.savings_pct.toFixed(1)}%)
        </div>
      </div>

      <svg
        viewBox={`0 0 ${viewW} ${viewH}`}
        className="telemetry-svg"
        role="img"
        aria-label="Voice FinOps unit economics comparison in dollars per 1,000 voice minutes"
      >
        {/* Grid lines */}
        {ticks.map((tick, idx) => {
          const x = xOf(tick);
          return (
            <g key={`cost-tick-${idx}`}>
              <line x1={x} y1={18} x2={x} y2={166} stroke="#27272A" strokeWidth={1} />
              <text
                x={x}
                y={184}
                textAnchor={idx === ticks.length - 1 ? "end" : "middle"}
                fill="#71717A"
                fontSize="9.5"
                fontFamily="JetBrains Mono, monospace"
              >
                ${tick.toFixed(2)}
              </text>
            </g>
          );
        })}

        {rows.map((row, idx) => {
          const y = 36 + idx * 68;
          const barH = 34;
          const segments = [
            { label: "GPU", val: row.econ.gpu_cost_per_1k_min_usd, color: row.accent },
            { label: "CPU", val: row.econ.sfu_cpu_cost_per_1k_min_usd, color: "#22D3EE" },
            { label: "TURN", val: row.econ.egress_turn_cost_per_1k_min_usd, color: "#A78BFA" },
            { label: "ORCH", val: row.econ.orchestration_cost_per_1k_min_usd, color: "#38BDF8" },
            { label: "PSTN", val: row.econ.pstn_sip_cost_per_1k_min_usd, color: "#F43F5E" },
          ];

          let cursor = 0;
          const totalX = xOf(row.econ.total_cost_per_1k_min_usd);

          return (
            <g key={row.key}>
              <text
                x={10}
                y={y + 13}
                fill="#F4F4F5"
                fontSize="10.2"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {row.title}
              </text>
              <text
                x={10}
                y={y + 28}
                fill={row.accent}
                fontSize="9.5"
                fontFamily="JetBrains Mono, monospace"
              >
                {row.sub}
              </text>

              <rect
                x={padLeft}
                y={y}
                width={chartW}
                height={barH}
                fill="#121318"
                stroke="#27272A"
                strokeWidth={1}
                rx={2}
              />

              {segments.map((seg) => {
                if (seg.val <= 0) return null;
                const sx = xOf(cursor);
                cursor += seg.val;
                const sw = Math.max(2, xOf(cursor) - sx);
                return (
                  <g key={`${row.key}-${seg.label}`}>
                    <rect
                      x={sx}
                      y={y + 2}
                      width={sw}
                      height={barH - 4}
                      fill={seg.color}
                      fillOpacity={0.86}
                      stroke="#09090B"
                      strokeWidth={1}
                      rx={1}
                    >
                      <title>{`${seg.label}: $${seg.val.toFixed(2)} / 1,000 voice min`}</title>
                    </rect>
                    {sw >= 48 && (
                      <text
                        x={sx + sw / 2}
                        y={y + 21}
                        textAnchor="middle"
                        fill={seg.color === "#F43F5E" ? "#FFE4E6" : "#09090B"}
                        fontSize="9"
                        fontWeight="700"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {seg.label} ${seg.val.toFixed(2)}
                      </text>
                    )}
                  </g>
                );
              })}

              <text
                x={Math.min(viewW - 6, totalX + 8)}
                y={y + 15}
                fill={row.accent}
                fontSize="11"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                ${row.econ.total_cost_per_1k_min_usd.toFixed(2)}
              </text>
              <text
                x={Math.min(viewW - 6, totalX + 8)}
                y={y + 29}
                fill="#A1A1AA"
                fontSize="8.8"
                fontFamily="JetBrains Mono, monospace"
              >
                / 1k min
              </text>
            </g>
          );
        })}

        {/* Legend Row */}
        <g transform={`translate(${padLeft}, 212)`}>
          {[
            { label: "S2S GPU", color: "#10B981", x: 0 },
            { label: "CASC GPU", color: "#FBBF24", x: 86 },
            { label: "SFU CPU", color: "#22D3EE", x: 178 },
            { label: "EGRESS/TURN", color: "#A78BFA", x: 266 },
            { label: "ORCH", color: "#38BDF8", x: 378 },
            { label: "SIP PSTN", color: "#F43F5E", x: 446 },
          ].map((item) => (
            <g key={item.label} transform={`translate(${item.x}, 0)`}>
              <rect x={0} y={-8} width={10} height={8} fill={item.color} rx={1} />
              <text x={14} y={0} fill="#A1A1AA" fontSize="9" fontFamily="JetBrains Mono, monospace">
                {item.label}
              </text>
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
};
