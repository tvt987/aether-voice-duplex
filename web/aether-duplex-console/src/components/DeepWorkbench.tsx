import React, { startTransition, useDeferredValue, useMemo, useState } from 'react';
import {
  type BargeInResponse,
  type EdgeRegionId,
  type GpuTierId,
  type IceTransportMode,
  type JitterSimResponse,
  type LatencyWaterfallResponse,
  type PipelineMode,
  type SipCodecMode,
  type SlaAuditResponse,
} from '../engines/duplexEngine';
import {
  CASCADED_ASR_LLM_TTS_STAGES,
  NATIVE_S2S_STAGES,
  cosineSimilarity,
  isEchoTranscript,
  jaccardSimilarity,
  latencyRatio,
  mouthToEarBudget,
  netEqTrace,
  vadHysteresisDetect,
} from '../engines/goldenParity';
import type { Locale, StudioTranslations } from '../i18n/translations';
import { EdgeMediaRouterPanel } from './EdgeMediaRouterPanel';
import { FadeEnvelopeSvg } from './FadeEnvelopeSvg';
import { LatencyWaterfallSvg } from './LatencyWaterfallSvg';
import { NetEqLabPanel } from './NetEqLabPanel';
import { SemanticEndpointingPanel } from './SemanticEndpointingPanel';
import { SlaGatePanel } from './SlaGatePanel';

export type DeepLabTab = 'WATERFALL' | 'NETEQ' | 'EOQ' | 'EDGE' | 'SLA';

export interface DeepWorkbenchProps {
  readonly locale: Locale;
  readonly t: StudioTranslations;
  readonly activeTab: DeepLabTab;
  readonly onSelectTab: (tab: DeepLabTab) => void;
  readonly mode: PipelineMode;
  readonly waterfall: LatencyWaterfallResponse;
  readonly bargeIn: BargeInResponse;
  readonly jitterSim: JitterSimResponse;
  readonly slaAudit: SlaAuditResponse;
  readonly slaColorClass: string;
  readonly jitterMs: number;
  readonly packetLossPct: number;
  readonly burstRatio: number;
  readonly networkRttMs: number;
  readonly opusFecEnabled: boolean;
  readonly callerRegion: EdgeRegionId;
  readonly sfuRegion: EdgeRegionId;
  readonly iceTransport: IceTransportMode;
  readonly turnFallbackPct: number;
  readonly pstnSipEnabled: boolean;
  readonly sipCodec: SipCodecMode;
  readonly concurrentCalls: number;
  readonly gpuTier: GpuTierId;
  readonly utilizationTargetPct: number;
  readonly copyFeedback: string;
  readonly onSetJitterMs: (v: number) => void;
  readonly onSetPacketLossPct: (v: number) => void;
  readonly onSetBurstRatio: (v: number) => void;
  readonly onSetNetworkRttMs: (v: number) => void;
  readonly onToggleOpusFec: () => void;
  readonly onApplyBaseline: () => void;
  readonly onInjectFault: () => void;
  readonly onSetCallerRegion: (r: EdgeRegionId) => void;
  readonly onSetSfuRegion: (r: EdgeRegionId) => void;
  readonly onSetIceTransport: (m: IceTransportMode) => void;
  readonly onSetTurnFallbackPct: (v: number) => void;
  readonly onTogglePstnSip: () => void;
  readonly onSetSipCodec: (c: SipCodecMode) => void;
  readonly onSetConcurrentCalls: (v: number) => void;
  readonly onSetGpuTier: (g: GpuTierId) => void;
  readonly onSetUtilizationTargetPct: (v: number) => void;
  readonly onCopyText: (label: string, content: string) => void;
  readonly onDownloadFile: (filename: string, content: string, mime: string) => void;
}

function buildA4VoiceArchitecturePdf(audit: SlaAuditResponse, mode: PipelineMode): string {
  const esc = (s: string): string => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const lines = [
    'AETHER VOICE DUPLEX // A4 ARCHITECTURE & SLA PROOF DOSSIER',
    'Architect: Truong Van Tinh (github.com/tvt987/aether-voice-duplex)',
    '------------------------------------------------------------------------',
    `Active Pipeline Mode   : ${mode === 'native_s2s' ? 'Native Full-Duplex S2S' : 'Cascaded ASR-LLM-TTS'}`,
    `Mouth-to-Ear E2E P50   : ${audit.waterfall.p50_e2e_ms.toFixed(1)} ms (P95: ${audit.waterfall.p95_e2e_ms.toFixed(1)} ms)`,
    `ITU-T G.107 E-Model    : R = ${audit.waterfall.r_factor.toFixed(2)} | MOS = ${audit.waterfall.mos_score.toFixed(2)} / 4.50`,
    `Silero VAD Barge-In    : ${audit.barge_in.vad_detection_ms.toFixed(0)} ms onset + ${audit.barge_in.fade_out_ramp_ms.toFixed(0)} ms exp(-4.60517) -40 dB fade`,
    `Effective Cut Span     : ${audit.barge_in.effective_cut_ms.toFixed(0)} ms | Residual Echo: ${audit.barge_in.residual_echo_dbfs.toFixed(1)} dBFS`,
    `False Self-Trigger     : ${audit.barge_in.echo_false_trigger_pct.toFixed(1)}% (AEC Healthy: ${audit.barge_in.aec_guard_healthy ? 'YES' : 'NO'})`,
    `WebRTC NetEQ Playout   : Target ${audit.jitter.target_buffer_ms.toFixed(0)} ms | Opus FEC Recovered: ${audit.jitter.fec_recovered_pct.toFixed(2)}%`,
    `Overall SLA Verdict    : ${audit.overall_status} (${audit.passed_gates}/${audit.total_gates} gates, ${audit.score_pct.toFixed(1)}%)`,
    '------------------------------------------------------------------------',
    `SDP Profile: ${audit.recommended_config.sdp_fmtp_line}`,
  ];

  let stream = 'BT\n/F1 11 Tf\n48 780 Td\n15 TL\n';
  lines.forEach((line, idx) => {
    stream += idx === 0 ? `(${esc(line)}) Tj\n` : `T* (${esc(line)}) Tj\n`;
  });
  stream += 'ET';

  const objs = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
    `5 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objs) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return pdf;
}

const ECHO_SAMPLES: ReadonlyArray<{
  labelEn: string;
  labelVi: string;
  lastTts: string;
  stt: string;
}> = [
  {
    labelEn: 'Acoustic Bleed (Reject)',
    labelVi: 'Vọng loa AI (Chặn)',
    lastTts: 'Your voucher order is confirmed across seven hundred stores with zero double spend.',
    stt: 'Your voucher order is confirmed across seven hundred stores with zero double',
  },
  {
    labelEn: 'Genuine Human Barge-In (Pass)',
    labelVi: 'Người thật ngắt lời (Cho qua)',
    lastTts: 'Your voucher order is confirmed across seven hundred stores with zero double spend.',
    stt: 'Wait hold on switch delivery to District One Ho Chi Minh City right now',
  },
];

export const DeepWorkbench: React.FC<DeepWorkbenchProps> = (props) => {
  const { locale, t, activeTab, onSelectTab, waterfall, bargeIn, slaAudit, mode, onDownloadFile } = props;
  const isVi = locale === 'vi';

  const [lastTtsText, setLastTtsText] = useState<string>(ECHO_SAMPLES[0].lastTts);
  const [sttCandidate, setSttCandidate] = useState<string>(ECHO_SAMPLES[1].stt);
  const [echoThreshold, setEchoThreshold] = useState<number>(0.7);
  const [lehmerSeedInput, setLehmerSeedInput] = useState<number>(1337);

  const deferredLastTts = useDeferredValue(lastTtsText);
  const deferredSttCandidate = useDeferredValue(sttCandidate);
  const deferredEchoThreshold = useDeferredValue(echoThreshold);
  const deferredLehmerSeed = useDeferredValue(lehmerSeedInput);

  const echoEval = useMemo(() => {
    const jaccard = jaccardSimilarity(deferredSttCandidate, deferredLastTts);
    const rejected = isEchoTranscript(deferredSttCandidate, deferredLastTts, deferredEchoThreshold);
    const embed16 = (txt: string): number[] => {
      const vec = new Array<number>(16).fill(0);
      const norm = txt.toLowerCase();
      for (let i = 0; i < norm.length - 2; i++) {
        const h = (norm.charCodeAt(i) * 31 + norm.charCodeAt(i + 1) * 17 + norm.charCodeAt(i + 2)) & 15;
        vec[h] += 1;
      }
      return vec;
    };
    const cosine = cosineSimilarity(embed16(deferredSttCandidate), embed16(deferredLastTts));
    return { jaccard, cosine, rejected };
  }, [deferredSttCandidate, deferredLastTts, deferredEchoThreshold]);

  const paritySummary = useMemo(() => {
    const nativeBudget = mouthToEarBudget(NATIVE_S2S_STAGES, 300);
    const cascadedBudget = mouthToEarBudget(CASCADED_ASR_LLM_TTS_STAGES, 300);
    const ratio = latencyRatio(cascadedBudget.totalMs, nativeBudget.totalMs);
    const trace = netEqTrace(deferredLehmerSeed, 40, 20, 0.03, 0.08);
    const sampleFrames = [
      -52, -50, -31, -29, -27, -26, -28, -30, -33, -38,
      -45, -46, -48, -49, -50, -51, -52, -52, -53, -53,
    ];
    const vad = vadHysteresisDetect(sampleFrames, {
      frameMs: 10,
      onThresholdDbfs: -34,
      offThresholdDbfs: -42,
      attackFrames: 3,
      hangoverFrames: 8,
    });
    return { nativeBudget, cascadedBudget, ratio, trace, vad };
  }, [deferredLehmerSeed]);

  const tabs: ReadonlyArray<{ id: DeepLabTab; en: string; vi: string }> = [
    { id: 'WATERFALL', en: '01 // Waterfall, -40dB & Echo Guard', vi: '01 // Thác trễ, -40dB & Lọc vọng' },
    { id: 'NETEQ', en: '02 // NetEQ Jitter & Opus FEC', vi: '02 // Đệm NetEQ & Opus FEC' },
    { id: 'EOQ', en: '03 // Prosodic Semantic EOQ', vi: '03 // Ngắt lượt Ngữ nghĩa EOQ' },
    { id: 'EDGE', en: '04 // Edge SFU & Voice FinOps', vi: '04 // Edge SFU & Chi phí Thoại' },
    { id: 'SLA', en: '05 // 4/4 SLA, SDP & A4 PDF', vi: '05 // Cổng SLA, SDP & Hồ sơ PDF' },
  ];

  return (
    <section id="deep-dsp-workbench" className="deep-workbench-section" aria-label="Coupled Full-Duplex DSP Workbench">
      <div className="workbench-header-bar">
        <div>
          <span className="panel-eyebrow">
            {isVi
              ? 'PHÒNG LAB DSP ĐỒNG BỘ TRỰC TIẾP VỚI BUỒNG 3D'
              : 'COUPLED SUB-200MS WEBRTC, SILERO VAD & GOLDEN-PARITY WORKBENCH'}
          </span>
          <h2 className="workbench-heading">
            {isVi
              ? 'Phân tích Thác trễ S2S, Bộ đệm NetEQ RFC 3550, Chống vọng Jaccard & Xuất chuẩn Sản xuất'
              : 'Mouth-to-Ear Latency Waterfall, RFC 3550 NetEQ, Echo-Rejection Guard & Production Exports'}
          </h2>
        </div>

        <button
          type="button"
          className="btn-studio active-emerald"
          onClick={() =>
            onDownloadFile(
              'aether-voice-architecture-proof-a4.pdf',
              buildA4VoiceArchitecturePdf(slaAudit, mode),
              'application/pdf',
            )
          }
          data-testid="btn-download-a4-pdf"
        >
          {isVi ? 'Tải Hồ sơ Kiến trúc A4 (.PDF)' : 'Download A4 Voice Proof (.PDF)'}
        </button>
      </div>

      <nav className="workbench-tabs" role="tablist" aria-label="Deep DSP Lab Modules">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`tab-btn ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => onSelectTab(tab.id)}
          >
            {isVi ? tab.vi : tab.en}
          </button>
        ))}
      </nav>

      {activeTab === 'WATERFALL' && (
        <div className="workbench-stack">
          <div className="two-col-grid">
            <LatencyWaterfallSvg waterfall={waterfall} t={t} />
            <FadeEnvelopeSvg bargeIn={bargeIn} t={t} />
          </div>

          <div className="two-col-grid">
            <div className="rack-panel">
              <div className="panel-header-row">
                <div>
                  <div className="panel-eyebrow">
                    {isVi ? 'BỘ LỌC CHỐNG VỌNG ÂM VĂN BẢN (JACCARD > 0.70)' : 'ECHO-REJECTION JACCARD & COSINE FILTER'}
                  </div>
                  <div className="panel-title">
                    {isVi
                      ? 'Loại trừ tự ngắt lời giả khi mic thu lại câu Agent vừa phát'
                      : 'Dual-Metric Transcript Echo Gate (70% Jaccard Lexical Threshold)'}
                  </div>
                </div>
                <span className={`hud-badge ${echoEval.rejected ? 'badge-crimson' : 'badge-emerald'}`}>
                  {echoEval.rejected
                    ? isVi
                      ? 'CHẶN VỌNG ÂM'
                      : 'ECHO REJECTED'
                    : isVi
                      ? 'LƯỢT NÓI HỢP LỆ'
                      : 'VALID HUMAN TURN'}
                </span>
              </div>

              <div className="preset-row">
                {ECHO_SAMPLES.map((s) => (
                  <button
                    key={s.labelEn}
                    type="button"
                    className="preset-btn"
                    onClick={() => {
                      startTransition(() => {
                        setLastTtsText(s.lastTts);
                        setSttCandidate(s.stt);
                      });
                    }}
                  >
                    {isVi ? s.labelVi : s.labelEn}
                  </button>
                ))}
              </div>

              <div className="echo-input-stack">
                <label className="echo-field">
                  <span>{isVi ? 'Câu Agent-TTS vừa phát' : 'Last Agent-TTS Playout'}</span>
                  <input
                    type="text"
                    className="studio-text-input"
                    value={lastTtsText}
                    onChange={(e) => setLastTtsText(e.target.value)}
                  />
                </label>
                <label className="echo-field">
                  <span>{isVi ? 'Chuỗi STT thu từ Loopback/Mic' : 'Incoming STT Candidate'}</span>
                  <input
                    type="text"
                    className="studio-text-input"
                    value={sttCandidate}
                    onChange={(e) => setSttCandidate(e.target.value)}
                  />
                </label>
                <label className="param-item">
                  <div className="param-top">
                    <span className="param-label">
                      {isVi ? 'Ngưỡng chặn Jaccard' : 'Jaccard Rejection Threshold'}
                    </span>
                    <span className="param-val">{(echoThreshold * 100).toFixed(0)}%</span>
                  </div>
                  <input
                    type="range"
                    className="studio-range"
                    min={0.4}
                    max={0.9}
                    step={0.05}
                    value={echoThreshold}
                    onChange={(e) => setEchoThreshold(Number(e.target.value))}
                  />
                </label>
              </div>

              <div className="aec-meter-grid">
                <div className="mini-stat">
                  <span className="mini-stat-label">JACCARD SIMILARITY</span>
                  <span className={`mini-stat-val ${echoEval.rejected ? 'tele-crimson' : 'tele-emerald'}`}>
                    {(echoEval.jaccard * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">TRIGRAM COSINE</span>
                  <span className="mini-stat-val tele-cyan">{echoEval.cosine.toFixed(3)}</span>
                </div>
              </div>
            </div>

            <div className="rack-panel">
              <div className="panel-header-row">
                <div>
                  <div className="panel-eyebrow">
                    {isVi ? 'ĐỐI SOÁT VECTOR CHUẨN TS == PYTHON' : 'LOCKED GOLDEN-VECTOR PARITY (TS == FASTAPI)'}
                  </div>
                  <div className="panel-title">
                    {isVi
                      ? 'Lehmer LCG 40 khung NetEQ · Ngân sách 255ms vs 980ms · VAD Trễ'
                      : 'Lehmer LCG 40-Frame NetEQ · 255ms vs 980ms Budget · Hysteresis VAD'}
                  </div>
                </div>
                <span className="hud-badge badge-emerald">80 VECTORS LOCKED</span>
              </div>

              <label className="param-item">
                <div className="param-top">
                  <span className="param-label">
                    {isVi ? 'Hạt giống Lehmer LCG (48271 mod 2^31-1)' : 'Lehmer LCG Seed (48271 mod 2147483647)'}
                  </span>
                  <span className="param-val">#{lehmerSeedInput}</span>
                </div>
                <input
                  type="range"
                  className="studio-range range-amber"
                  min={1}
                  max={9999}
                  step={16}
                  value={lehmerSeedInput}
                  onChange={(e) => setLehmerSeedInput(Number(e.target.value))}
                />
              </label>

              <div className="aec-meter-grid">
                <div className="mini-stat">
                  <span className="mini-stat-label">NATIVE S2S BUDGET</span>
                  <span className="mini-stat-val tele-emerald">
                    {paritySummary.nativeBudget.totalMs} ms (+{paritySummary.nativeBudget.headroomMs}ms)
                  </span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">CASCADED RATIO</span>
                  <span className="mini-stat-val tele-amber">
                    {paritySummary.cascadedBudget.totalMs} ms ({paritySummary.ratio.toFixed(2)}x)
                  </span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">RFC 3550 SMOOTHED J</span>
                  <span className="mini-stat-val tele-cyan">
                    {paritySummary.trace.finalSmoothedJitterMs.toFixed(2)} ms
                  </span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">NETEQ MAX PLAYOUT</span>
                  <span className="mini-stat-val tele-emerald">
                    {paritySummary.trace.maxPlayoutTargetMs} ms ({paritySummary.trace.lossCount}/40 lost)
                  </span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">VAD ONSET / TURN-END</span>
                  <span className="mini-stat-val tele-cyan">
                    {paritySummary.vad.speechOnsetMs ?? 0}ms / {paritySummary.vad.turnEndMs ?? 0}ms
                  </span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">HANGOVER LATENCY</span>
                  <span className="mini-stat-val tele-emerald">
                    {paritySummary.vad.decisionLatencyMs} ms (&lt;= 300ms)
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'NETEQ' && (
        <NetEqLabPanel
          t={t}
          jitterMs={props.jitterMs}
          packetLossPct={props.packetLossPct}
          burstRatio={props.burstRatio}
          networkRttMs={props.networkRttMs}
          opusFecEnabled={props.opusFecEnabled}
          jitterSim={props.jitterSim}
          onSetJitterMs={props.onSetJitterMs}
          onSetPacketLossPct={props.onSetPacketLossPct}
          onSetBurstRatio={props.onSetBurstRatio}
          onSetNetworkRttMs={props.onSetNetworkRttMs}
          onToggleOpusFec={props.onToggleOpusFec}
        />
      )}

      {activeTab === 'EOQ' && (
        <SemanticEndpointingPanel
          t={t}
          copyFeedback={props.copyFeedback}
          onCopyText={props.onCopyText}
          onDownloadFile={props.onDownloadFile}
        />
      )}

      {activeTab === 'EDGE' && (
        <EdgeMediaRouterPanel
          t={t}
          slaAudit={props.slaAudit}
          opusFecEnabled={props.opusFecEnabled}
          jitterMs={props.jitterMs}
          packetLossPct={props.packetLossPct}
          callerRegion={props.callerRegion}
          sfuRegion={props.sfuRegion}
          iceTransport={props.iceTransport}
          turnFallbackPct={props.turnFallbackPct}
          pstnSipEnabled={props.pstnSipEnabled}
          sipCodec={props.sipCodec}
          concurrentCalls={props.concurrentCalls}
          gpuTier={props.gpuTier}
          utilizationTargetPct={props.utilizationTargetPct}
          copyFeedback={props.copyFeedback}
          onSetCallerRegion={props.onSetCallerRegion}
          onSetSfuRegion={props.onSetSfuRegion}
          onSetIceTransport={props.onSetIceTransport}
          onSetTurnFallbackPct={props.onSetTurnFallbackPct}
          onTogglePstnSip={props.onTogglePstnSip}
          onSetSipCodec={props.onSetSipCodec}
          onSetConcurrentCalls={props.onSetConcurrentCalls}
          onSetGpuTier={props.onSetGpuTier}
          onSetUtilizationTargetPct={props.onSetUtilizationTargetPct}
          onCopyText={props.onCopyText}
          onDownloadFile={props.onDownloadFile}
        />
      )}

      {activeTab === 'SLA' && (
        <SlaGatePanel
          t={t}
          slaAudit={props.slaAudit}
          slaColorClass={props.slaColorClass}
          copyFeedback={props.copyFeedback}
          onApplyBaseline={props.onApplyBaseline}
          onInjectFault={props.onInjectFault}
          onCopyText={props.onCopyText}
          onDownloadFile={props.onDownloadFile}
        />
      )}
    </section>
  );
};

export default DeepWorkbench;
