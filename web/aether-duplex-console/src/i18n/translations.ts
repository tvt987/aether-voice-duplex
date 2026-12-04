export type Locale = "en" | "vi";

export interface StudioTranslations {
  // Header & Brand
  brandEyebrow: string;
  brandTitle: string;
  brandSub: string;
  kpiP50: string;
  kpiP95: string;
  kpiMos: string;
  kpiBargeCut: string;
  kpiAecErle: string;
  kpiSlaGate: string;

  // Tabs
  tab01: string;
  tab02: string;
  tab03: string;
  tab04: string;

  // Tab 01: Arena
  fireBargeIn: string;
  ready: string;
  audioLive: string;
  audioMuted: string;
  modeNativeS2s: string;
  modeCascaded: string;
  waveguideKicker: string;
  camWaveguide: string;
  camAecCore: string;
  camTop: string;
  chUplink: string;
  chDownlink: string;
  chVadCore: string;
  erleLocked: string;
  echoBleed: string;
  erleMin: string;
  vadEyebrow: string;
  vadTitle: string;
  aecLockedBadge: string;
  echoLoopBadge: string;
  sliderVadWindow: string;
  sliderFadeRamp: string;
  sliderAecErle: string;
  sliderSpeechEnergy: string;
  sliderComputeLoad: string;
  statResidualEcho: string;
  statFalseTrigger: string;
  statBufferFlush: string;
  statTalkOverSpan: string;
  waterfallEyebrow: string;
  waterfallTitle: string;
  waterfallDeltaPrefix: string;
  waterfallFasterSuffix: string;
  waterfallSlaCeiling: string;
  fadeEyebrow: string;
  fadeTitlePrefix: string;
  fadeTitleSuffix: string;
  cutBadgePrefix: string;

  // Tab 02: NetEQ
  neteqCtrlEyebrow: string;
  neteqCtrlTitle: string;
  sliderJitter: string;
  sliderLoss: string;
  sliderBurst: string;
  sliderRtt: string;
  opusFecEnabled: string;
  opusFecDisabled: string;
  statFecEff: string;
  statLateUnderruns: string;
  statMosNoFec: string;
  statFecLift: string;
  kpiTargetDepth: string;
  kpiFecRecovered: string;
  kpiPlcConcealed: string;
  kpiTransportMos: string;
  neteqChartEyebrow: string;
  neteqChartTitle: string;
  neteqTargetBadge: string;
  neteqFramesUnit: string;
  rtpLogEyebrow: string;
  rtpLogTitle: string;
  effectiveDelivery: string;
  colRtpSeq: string;
  colTimeMs: string;
  colArrivalJitter: string;
  colNeteqDepth: string;
  colRecoveryStatus: string;

  // Tab 03: SLA Gate
  slaGateEyebrow: string;
  slaStatusPrefix: string;
  slaOf: string;
  slaSatisfied: string;
  btnApplyBaseline: string;
  btnInjectFault: string;
  slaActual: string;
  slaTarget: string;
  slaMargin: string;
  sdpEyebrow: string;
  sdpTitle: string;
  copySdp: string;
  exportSdp: string;
  livekitEyebrow: string;
  livekitTitle: string;
  copyJson: string;
  exportJson: string;

  // Tab 04: SIP / TURN / Edge Media Router
  edgeCtrlEyebrow: string;
  edgeCtrlTitle: string;
  callerOriginLabel: string;
  sfuPlacementLabel: string;
  snapOptimalPop: string;
  optimalPopBadge: string;
  suboptimalPopBadge: string;
  iceTransportLabel: string;
  iceDirect: string;
  iceTurnUdp: string;
  iceTurnTls: string;
  sliderTurnFallback: string;
  pstnBridgeLabel: string;
  pstnEnabledBtn: string;
  pstnDisabledBtn: string;
  sipCodecLabel: string;
  sipG711: string;
  sipG722: string;
  clusterSizingEyebrow: string;
  clusterSizingTitle: string;
  sliderConcurrentCalls: string;
  gpuTierLabel: string;
  sliderUtilTarget: string;
  kpiEdgeRtt: string;
  kpiNativeCost1k: string;
  kpiCascadedCost1k: string;
  kpiUnitSavings: string;
  kpiNativeCluster: string;
  kpiCascadedCluster: string;
  kpiMonthlyRunrate: string;
  kpiEdgeMos: string;
  edgeRttChartEyebrow: string;
  edgeRttChartTitle: string;
  edgeBudgetPass: string;
  edgeBudgetFail: string;
  edgeCostChartEyebrow: string;
  edgeCostChartTitle: string;
  edgeUnitCostSavings: string;
  regionMatrixEyebrow: string;
  regionMatrixTitle: string;
  colPopRegion: string;
  colBackboneRtt: string;
  colTurnPenalty: string;
  colSipPenalty: string;
  colTotalRtt: string;
  colNativeP50: string;
  colEdgeMos: string;
  colNative1k: string;
  colCascaded1k: string;
  yamlExportEyebrow: string;
  yamlExportTitle: string;
  copyYaml: string;
  exportYaml: string;
  scorecardExportEyebrow: string;
  scorecardExportTitle: string;

  // Footer & Feedback
  copiedSuffix: string;
  copyManualSuffix: string;
  footerLeft: string;
  footerRight: string;
}

export const TRANSLATIONS: Record<Locale, StudioTranslations> = {
  en: {
    brandEyebrow: "AETHER VOICE DUPLEX v2.0 // MASTERING STUDIO DSP & EDGE FINOPS BENCH",
    brandTitle: "Full-Duplex S2S Pipeline, WebRTC NetEQ & Global Edge Router",
    brandSub:
      "ITU-T G.107 E-Model | 50ms Silero VAD + 80ms Exp Ramp | Opus FEC | TURN-TLS & Voice FinOps",
    kpiP50: "E2E P50 TURN",
    kpiP95: "E2E P95 TAIL",
    kpiMos: "G.107 MOS",
    kpiBargeCut: "BARGE-IN CUT",
    kpiAecErle: "AEC ERLE",
    kpiSlaGate: "SLA GATE",

    tab01: "01 // 3D WAVEGUIDE & 50MS BARGE-IN",
    tab02: "02 // WEBRTC NETEQ & OPUS FEC LAB",
    tab03: "03 // TELEMETRY SLA GATE & SDP",
    tab04: "04 // SIP / TURN RELAY & EDGE ROUTER",

    fireBargeIn: "FIRE HUMAN BARGE-IN",
    ready: "READY",
    audioLive: "WEB AUDIO SYNTH: LIVE 80MS FADE",
    audioMuted: "WEB AUDIO SYNTH: MUTED",
    modeNativeS2s: "NATIVE FULL-DUPLEX S2S (~255MS)",
    modeCascaded: "CASCADED ASR-LLM-TTS (~980MS)",
    waveguideKicker: "3D DUAL-STREAM ACOUSTIC WAVEGUIDE",
    camWaveguide: "WAVEGUIDE",
    camAecCore: "AEC CORE",
    camTop: "TOP",
    chUplink: "CH-A USER UPLINK (MIC)",
    chDownlink: "CH-B AI DOWNLINK (GAIN",
    chVadCore: "50MS VAD / AEC CORE",
    erleLocked: "ERLE LOCKED",
    echoBleed: "ECHO BLEED",
    erleMin: "MIN",
    vadEyebrow: "ACOUSTIC FRONT-END & VAD INTERLOCK",
    vadTitle: "50MS SILERO VAD, 80MS FADE & AEC ERLE RACK",
    aecLockedBadge: "AEC LOCKED",
    echoLoopBadge: "ECHO LOOP",
    sliderVadWindow: "SILERO VAD DETECTION WINDOW",
    sliderFadeRamp: "EXPONENTIAL FADE-OUT RAMP",
    sliderAecErle: "AEC ERLE SUPPRESSION (ECHO GUARD)",
    sliderSpeechEnergy: "HUMAN BARGE-IN SPEECH LEVEL",
    sliderComputeLoad: "INFERENCE COMPUTE LOAD FACTOR",
    statResidualEcho: "RESIDUAL ECHO LEVEL",
    statFalseTrigger: "ECHO FALSE-TRIGGER",
    statBufferFlush: "BUFFER FLUSH LATENCY",
    statTalkOverSpan: "TOTAL TALK-OVER SPAN",
    waterfallEyebrow: "MOUTH-TO-EAR TURN LATENCY WATERFALL",
    waterfallTitle: "NATIVE S2S VS CASCADED ASR-LLM-TTS (P50 / P95 / ITU-T G.107)",
    waterfallDeltaPrefix: "DELTA",
    waterfallFasterSuffix: "FASTER",
    waterfallSlaCeiling: "P95 SLA CEILING",
    fadeEyebrow: "BARGE-IN GAIN ATTENUATION ENVELOPE",
    fadeTitlePrefix: "VAD ONSET + FLUSH +",
    fadeTitleSuffix: "EXP RAMP",
    cutBadgePrefix: "CUT",

    neteqCtrlEyebrow: "TRANSPORT IMPAIRMENT SIMULATOR",
    neteqCtrlTitle: "WEBRTC NETEQ & OPUS IN-BAND FEC CONTROLS",
    sliderJitter: "RTP ARRIVAL JITTER",
    sliderLoss: "PACKET LOSS RATE",
    sliderBurst: "GILBERT-ELLIOTT BURST RATIO",
    sliderRtt: "NETWORK ROUND-TRIP TIME (RTT)",
    opusFecEnabled: "ENABLED (+7.2 KBPS)",
    opusFecDisabled: "DISABLED (PLC ONLY)",
    statFecEff: "FEC RECOVERY EFF",
    statLateUnderruns: "LATE UNDERRUNS",
    statMosNoFec: "MOS WITHOUT FEC",
    statFecLift: "FEC MOS LIFT",
    kpiTargetDepth: "NETEQ TARGET DEPTH",
    kpiFecRecovered: "OPUS FEC RECOVERED",
    kpiPlcConcealed: "DEEP PLC CONCEALED",
    kpiTransportMos: "EFFECTIVE TRANSPORT MOS",
    neteqChartEyebrow: "WEBRTC NETEQ 40-FRAME RTP TELEMETRY TRACE",
    neteqChartTitle: "ARRIVAL JITTER DISTRIBUTION VS ADAPTIVE TARGET PLAYOUT DEPTH",
    neteqTargetBadge: "TARGET",
    neteqFramesUnit: "FRAMES",
    rtpLogEyebrow: "DETERMINISTIC 20MS OPUS FRAME LOG",
    rtpLogTitle: "RTP PACKET SEQUENCE, ARRIVAL JITTER & NETEQ ACTION",
    effectiveDelivery: "EFFECTIVE DELIVERY",
    colRtpSeq: "RTP SEQ",
    colTimeMs: "TIME (MS)",
    colArrivalJitter: "ARRIVAL JITTER",
    colNeteqDepth: "NETEQ DEPTH",
    colRecoveryStatus: "RECOVERY STATUS",

    slaGateEyebrow: "PRODUCTION AUDIO TELEMETRY QUALITY GATE",
    slaStatusPrefix: "STATUS:",
    slaOf: "OF",
    slaSatisfied: "SLAS SATISFIED",
    btnApplyBaseline: "APPLY NATIVE S2S SLA BASELINE",
    btnInjectFault: "INJECT CASCADED + ECHO FAULT",
    slaActual: "ACTUAL:",
    slaTarget: "SLA:",
    slaMargin: "MARGIN:",
    sdpEyebrow: "WEBRTC SDP AUDIO MEDIA PROFILE",
    sdpTitle: "OPUS 48KHZ FMTP & NETEQ CONSTRAINTS",
    copySdp: "COPY SDP",
    exportSdp: "EXPORT .SDP",
    livekitEyebrow: "LIVEKIT / FULL-DUPLEX S2S AGENT SPEC",
    livekitTitle: "PRODUCTION JSON DEPLOYMENT CONFIG",
    copyJson: "COPY JSON",
    exportJson: "EXPORT .JSON",

    edgeCtrlEyebrow: "GLOBAL MEDIA TOPOLOGY & TRANSPORT PATH",
    edgeCtrlTitle: "MULTI-REGION EDGE SFU, TURN-TLS & SIP PSTN BRIDGE",
    callerOriginLabel: "CALLER ORIGIN POP",
    sfuPlacementLabel: "ACTIVE EDGE SFU PLACEMENT",
    snapOptimalPop: "SNAP TO OPTIMAL POP",
    optimalPopBadge: "OPTIMAL POP",
    suboptimalPopBadge: "CROSS-REGION HOP",
    iceTransportLabel: "ICE / TURN RELAY TRANSPORT PATH",
    iceDirect: "DIRECT ICE/STUN (UDP)",
    iceTurnUdp: "TURN-UDP RELAY (+28..48MS)",
    iceTurnTls: "TURN-TLS 443 (+45..65MS)",
    sliderTurnFallback: "FLEET TURN-TLS FALLBACK RATIO",
    pstnBridgeLabel: "SIP TRUNK PSTN GATEWAY",
    pstnEnabledBtn: "PSTN SIP TRUNK: ACTIVE (+TRANSCODE)",
    pstnDisabledBtn: "PURE WEBRTC OPUS: NO PSTN TRANSCODE",
    sipCodecLabel: "PSTN CARRIER CODEC -> OPUS 48KHZ",
    sipG711: "G.711 PCMU 8KHZ (+40MS / $8.50)",
    sipG722: "G.722 WB 16KHZ (+30MS / $9.50)",
    clusterSizingEyebrow: "S2S GPU / CPU CLUSTER SIZING & FINOPS",
    clusterSizingTitle: "1,000-CALL VOICE INFRASTRUCTURE UNIT ECONOMICS",
    sliderConcurrentCalls: "CONCURRENT ACTIVE CALLS",
    gpuTierLabel: "INFERENCE GPU ACCELERATOR TIER",
    sliderUtilTarget: "PEAK PROVISIONING UTILIZATION",
    kpiEdgeRtt: "TOTAL EDGE RTT",
    kpiNativeCost1k: "NATIVE S2S ($/1K MIN)",
    kpiCascadedCost1k: "CASCADED ($/1K MIN)",
    kpiUnitSavings: "S2S FINOPS SAVINGS",
    kpiNativeCluster: "NATIVE S2S CLUSTER",
    kpiCascadedCluster: "CASCADED CLUSTER",
    kpiMonthlyRunrate: "EST. MONTHLY RUNRATE",
    kpiEdgeMos: "EDGE SESSION MOS",
    edgeRttChartEyebrow: "GLOBAL EDGE SFU ROUTING BENCHMARK",
    edgeRttChartTitle: "MULTI-REGION RTT + TURN RELAY + SIP TRANSCODE BREAKDOWN",
    edgeBudgetPass: "<= 150MS EDGE BUDGET",
    edgeBudgetFail: "> 150MS BUDGET BREACH",
    edgeCostChartEyebrow: "VOICE FINOPS UNIT ECONOMICS ($ / 1,000 VOICE MIN)",
    edgeCostChartTitle: "NATIVE FULL-DUPLEX S2S VS CASCADED WHISPER + LLM + TTS",
    edgeUnitCostSavings: "UNIT SAVINGS",
    regionMatrixEyebrow: "4-REGION EDGE POP MATRIX",
    regionMatrixTitle: "CLICK ANY EDGE POP TO RE-ROUTE LIVE MEDIA SFU",
    colPopRegion: "EDGE SFU POP",
    colBackboneRtt: "BACKBONE RTT",
    colTurnPenalty: "TURN OVERHEAD",
    colSipPenalty: "SIP TRANSCODE",
    colTotalRtt: "TOTAL RTT",
    colNativeP50: "S2S P50 E2E",
    colEdgeMos: "EDGE MOS",
    colNative1k: "S2S $/1K MIN",
    colCascaded1k: "CASC $/1K MIN",
    yamlExportEyebrow: "LIVEKIT EDGE SFU & SIP TRUNK MANIFEST",
    yamlExportTitle: "PRODUCTION MULTI-REGION YAML DEPLOYMENT",
    copyYaml: "COPY YAML",
    exportYaml: "EXPORT .YAML",
    scorecardExportEyebrow: "VOICE OPS & FINOPS SCORECARD",
    scorecardExportTitle: "SCHEMA V2.0 JSON AUDIT EXPORT",

    copiedSuffix: "COPIED TO CLIPBOARD",
    copyManualSuffix: "READY FOR MANUAL COPY",
    footerLeft:
      "AETHER VOICE DUPLEX v2.0 // DETERMINISTIC TS-PYTHON ENGINE PARITY (ITU-T G.107 + NETEQ + SILERO VAD + EDGE FINOPS)",
    footerRight: "ARCHITECT: TRUONG VAN TINH (GITHUB.COM/TVT987/AETHER-VOICE-DUPLEX)",
  },
  vi: {
    brandEyebrow: "AETHER VOICE DUPLEX v2.0 // PHÒNG LAB DSP ÂM THANH & EDGE FINOPS",
    brandTitle: "Đường Ống S2S Song Công, WebRTC NetEQ & Định Tuyến Edge Toàn Cầu",
    brandSub:
      "Chuẩn ITU-T G.107 | Silero VAD 50ms + Tắt Dần 80ms | Opus FEC | TURN-TLS & Voice FinOps",
    kpiP50: "ĐỘ TRỄ P50",
    kpiP95: "ĐUÔI P95",
    kpiMos: "ĐIỂM MOS G.107",
    kpiBargeCut: "CẮT NGẮT LỜI",
    kpiAecErle: "CHỐNG VỌNG AEC",
    kpiSlaGate: "CỔNG SLA",

    tab01: "01 // SÓNG ÂM 3D & NGẮT LỜI 50MS",
    tab02: "02 // BỘ ĐỆM NETEQ & OPUS FEC",
    tab03: "03 // KIỂM ĐỊNH SLA & XUẤT SDP",
    tab04: "04 // SIP / TURN RELAY & ĐỊNH TUYẾN EDGE",

    fireBargeIn: "KÍCH HOẠT NGƯỜI DÙNG NGẮT LỜI",
    ready: "SẴN SÀNG",
    audioLive: "BỘ TỔNG HỢP WEB AUDIO: BẬT (FADE 80MS)",
    audioMuted: "BỘ TỔNG HỢP WEB AUDIO: ĐANG TẮT",
    modeNativeS2s: "S2S SONG CÔNG GỐC (~255MS)",
    modeCascaded: "CHUỖI NỐI TIẾP ASR-LLM-TTS (~980MS)",
    waveguideKicker: "ỐNG DẪN SÓNG ÂM THANH 3D HAI CHIỀU",
    camWaveguide: "ỐNG SÓNG",
    camAecCore: "LÕI AEC",
    camTop: "TRÊN CAO",
    chUplink: "KÊNH A: MIC NGƯỜI DÙNG",
    chDownlink: "KÊNH B: AI PHÁT RA (ÂM LƯỢNG",
    chVadCore: "LÕI VAD 50MS / AEC",
    erleLocked: "KHÓA VỌNG ÂM",
    echoBleed: "RÒ RỈ VỌNG ÂM",
    erleMin: "TỐI THIỂU",
    vadEyebrow: "TIỀN XỬ LÝ ÂM THANH & KHÓA LIÊN ĐỘNG VAD",
    vadTitle: "CẤU HÌNH SILERO VAD 50MS, FADE 80MS & AEC ERLE",
    aecLockedBadge: "AEC AN TOÀN",
    echoLoopBadge: "LỖI VỌNG ÂM",
    sliderVadWindow: "CỬA SỔ NHẬN DIỆN SILERO VAD",
    sliderFadeRamp: "THỜI GIAN TẮT DẦN HÀM MŨ",
    sliderAecErle: "MỨC TRIỆT VỌNG ÂM AEC ERLE",
    sliderSpeechEnergy: "CƯỜNG ĐỘ GIỌNG NGẮT LỜI",
    sliderComputeLoad: "HỆ SỐ TẢI SUY LUẬN GPU",
    statResidualEcho: "VỌNG ÂM DƯ CÒN LẠI",
    statFalseTrigger: "TỶ LỆ TỰ NGẮT GIẢ",
    statBufferFlush: "ĐỘ TRỄ XÓA BỘ ĐỆM",
    statTalkOverSpan: "TỔNG THỜI GIAN NÓI ĐÈ",
    waterfallEyebrow: "THÁC ĐỘ TRỄ HỘI THOẠI MIỆNG-ĐẾN-TAI",
    waterfallTitle: "SO SÁNH S2S GỐC VÀ CHUỖI ASR-LLM-TTS (P50 / P95 / G.107)",
    waterfallDeltaPrefix: "GIẢM",
    waterfallFasterSuffix: "NHANH HƠN",
    waterfallSlaCeiling: "TRẦN SLA P95",
    fadeEyebrow: "ĐƯỜNG BAO SUY GIẢM ÂM LƯỢNG KHI NGẮT LỜI",
    fadeTitlePrefix: "VAD + XÓA BỘ ĐỆM +",
    fadeTitleSuffix: "FADE HÀM MŨ",
    cutBadgePrefix: "CẮT",

    neteqCtrlEyebrow: "BỘ MÔ PHỎNG SUY HAO TRUYỀN TẢI",
    neteqCtrlTitle: "ĐIỀU KHIỂN WEBRTC NETEQ & OPUS IN-BAND FEC",
    sliderJitter: "ĐỘ RUNG GÓI TIN RTP (JITTER)",
    sliderLoss: "TỶ LỆ MẤT GÓI TIN",
    sliderBurst: "HỆ SỐ MẤT GÓI CỤM GILBERT-ELLIOTT",
    sliderRtt: "ĐỘ TRỄ MẠNG HAI CHIỀU (RTT)",
    opusFecEnabled: "ĐANG BẬT (+7.2 KBPS)",
    opusFecDisabled: "ĐANG TẮT (CHỈ DÙNG PLC)",
    statFecEff: "HIỆU SUẤT PHỤC HỒI FEC",
    statLateUnderruns: "GÓI TRỄ BỊ LOẠI",
    statMosNoFec: "MOS KHÔNG CÓ FEC",
    statFecLift: "MỨC TĂNG MOS TỪ FEC",
    kpiTargetDepth: "ĐỘ SÂU BỘ ĐỆM NETEQ",
    kpiFecRecovered: "FEC PHỤC HỒI ĐƯỢC",
    kpiPlcConcealed: "DEEP PLC CHE KHUYẾT",
    kpiTransportMos: "MOS TRUYỀN TẢI THỰC TẾ",
    neteqChartEyebrow: "DẤU VẾT 40 KHUNG RTP WEBRTC NETEQ",
    neteqChartTitle: "PHÂN BỐ JITTER ĐẾN VS ĐỘ SÂU PHÁT THÍCH ỨNG NETEQ",
    neteqTargetBadge: "MỤC TIÊU",
    neteqFramesUnit: "KHUNG",
    rtpLogEyebrow: "NHẬT KÝ 20MS KHUNG OPUS TẤT ĐỊNH",
    rtpLogTitle: "SỐ THỨ TỰ RTP, JITTER ĐẾN & HÀNH ĐỘNG NETEQ",
    effectiveDelivery: "TỶ LỆ GIAO THÀNH CÔNG",
    colRtpSeq: "MÃ RTP",
    colTimeMs: "THỜI ĐIỂM",
    colArrivalJitter: "JITTER ĐẾN",
    colNeteqDepth: "ĐỘ SÂU NETEQ",
    colRecoveryStatus: "TRẠNG THÁI XỬ LÝ",

    slaGateEyebrow: "CỔNG KIỂM SOÁT CHẤT LƯỢNG ÂM THANH SẢN XUẤT",
    slaStatusPrefix: "TRẠNG THÁI:",
    slaOf: "TRÊN",
    slaSatisfied: "TIÊU CHÍ SLA ĐẠT",
    btnApplyBaseline: "ÁP DỤNG CẤU HÌNH CHUẨN S2S",
    btnInjectFault: "TIÊM LỖI CHUỖI NỐI TIẾP + VỌNG ÂM",
    slaActual: "THỰC TẾ:",
    slaTarget: "SLA:",
    slaMargin: "BIÊN ĐỘ:",
    sdpEyebrow: "HỒ SƠ MEDIA WEBRTC SDP",
    sdpTitle: "THAM SỐ OPUS 48KHZ FMTP & RÀNG BUỘC NETEQ",
    copySdp: "SAO CHÉP SDP",
    exportSdp: "XUẤT .SDP",
    livekitEyebrow: "CẤU HÌNH LIVEKIT / AGENT S2S SONG CÔNG",
    livekitTitle: "HỒ SƠ TRIỂN KHAI JSON SẢN XUẤT",
    copyJson: "SAO CHÉP JSON",
    exportJson: "XUẤT .JSON",

    edgeCtrlEyebrow: "KIẾN TRÚC MẠNG EDGE TOÀN CẦU & TRUYỀN TẢI",
    edgeCtrlTitle: "ĐẶT CỤM EDGE SFU ĐA VÙNG, TURN-TLS & CẦU NỐI SIP PSTN",
    callerOriginLabel: "VÙNG NGƯỜI GỌI (CALLER ORIGIN)",
    sfuPlacementLabel: "VÙNG ĐẶT MÁY CHỦ EDGE SFU",
    snapOptimalPop: "CHỌN VÙNG TỐI ƯU",
    optimalPopBadge: "VÙNG TỐI ƯU",
    suboptimalPopBadge: "VÒNG LIÊN LỤC ĐỊA",
    iceTransportLabel: "LỘ TRÌNH TRUYỀN TẢI ICE / TURN RELAY",
    iceDirect: "ICE/STUN TRỰC TIẾP (UDP)",
    iceTurnUdp: "TURN-UDP RELAY (+28..48MS)",
    iceTurnTls: "TURN-TLS 443 (+45..65MS)",
    sliderTurnFallback: "TỶ LỆ GỌI QUA TURN-TLS TOÀN HỆ THỐNG",
    pstnBridgeLabel: "CỔNG SIP TRUNK MẠNG ĐIỆN THOẠI PSTN",
    pstnEnabledBtn: "SIP TRUNK PSTN: ĐANG BẬT (+CHUYỂN MÃ)",
    pstnDisabledBtn: "THUẦN WEBRTC OPUS: KHÔNG CHUYỂN MÃ PSTN",
    sipCodecLabel: "CHUẨN MÃ HÓA PSTN -> OPUS 48KHZ",
    sipG711: "G.711 PCMU 8KHZ (+40MS / $8.50)",
    sipG722: "G.722 BĂNG RỘNG 16KHZ (+30MS / $9.50)",
    clusterSizingEyebrow: "QUY MÔ CỤM GPU / CPU S2S & FINOPS",
    clusterSizingTitle: "KINH TẾ ĐƠN VỊ 1.000 CUỘC GỌI ĐỒNG THỜI",
    sliderConcurrentCalls: "SỐ CUỘC GỌI ĐỒNG THỜI",
    gpuTierLabel: "PHÂN KHÚC GPU SUY LUẬN",
    sliderUtilTarget: "NGƯỠNG TẢI ĐÍCH DỰ PHÒNG",
    kpiEdgeRtt: "TỔNG RTT EDGE",
    kpiNativeCost1k: "S2S GỐC ($/1K PHÚT)",
    kpiCascadedCost1k: "NỐI TIẾP ($/1K PHÚT)",
    kpiUnitSavings: "TIẾT KIỆM FINOPS",
    kpiNativeCluster: "CỤM HẠ TẦNG S2S",
    kpiCascadedCluster: "CỤM NỐI TIẾP",
    kpiMonthlyRunrate: "CHI PHÍ THÁNG ƯỚC TÍNH",
    kpiEdgeMos: "MOS PHIÊN EDGE",
    edgeRttChartEyebrow: "ĐO ĐỘ TRỄ ĐỊNH TUYẾN EDGE SFU TOÀN CẦU",
    edgeRttChartTitle: "PHÂN RÃ RTT CÁP QUANG + TURN RELAY + CHUYỂN MÃ SIP",
    edgeBudgetPass: "<= 150MS NGÂN SÁCH EDGE",
    edgeBudgetFail: "> 150MS VƯỢT NGÂN SÁCH",
    edgeCostChartEyebrow: "FINOPS ÂM THANH ($ / 1.000 PHÚT THOẠI)",
    edgeCostChartTitle: "SO SÁNH S2S GỐC VS WHISPER + LLM + TTS NỐI TIẾP",
    edgeUnitCostSavings: "TIẾT KIỆM",
    regionMatrixEyebrow: "MA TRẬN 4 CỤM EDGE POP TOÀN CẦU",
    regionMatrixTitle: "NHẤN VÀO BẤT KỲ VÙNG NÀO ĐỂ CHUYỂN LUỒNG SFU",
    colPopRegion: "VÙNG EDGE SFU",
    colBackboneRtt: "RTT CÁP QUANG",
    colTurnPenalty: "TRỄ TURN",
    colSipPenalty: "TRỄ SIP",
    colTotalRtt: "TỔNG RTT",
    colNativeP50: "S2S P50 E2E",
    colEdgeMos: "EDGE MOS",
    colNative1k: "S2S $/1K PHÚT",
    colCascaded1k: "CASC $/1K PHÚT",
    yamlExportEyebrow: "CẤU HÌNH LIVEKIT EDGE SFU & SIP TRUNK",
    yamlExportTitle: "HỒ SƠ YAML TRIỂN KHAI ĐA VÙNG",
    copyYaml: "SAO CHÉP YAML",
    exportYaml: "XUẤT .YAML",
    scorecardExportEyebrow: "BẢNG ĐIỂM VOICE OPS & FINOPS",
    scorecardExportTitle: "XUẤT KIỂM TOÁN JSON SCHEMA V2.0",

    copiedSuffix: "ĐÃ SAO CHÉP VÀO BỘ NHỚ",
    copyManualSuffix: "SẴN SÀNG SAO CHÉP THỦ CÔNG",
    footerLeft:
      "AETHER VOICE DUPLEX v2.0 // ĐỒNG BỘ TOÁN HỌC TS-PYTHON (ITU-T G.107 + NETEQ + SILERO VAD + EDGE FINOPS)",
    footerRight: "KIẾN TRÚC SƯ: TRƯƠNG VĂN TÌNH (GITHUB.COM/TVT987/AETHER-VOICE-DUPLEX)",
  },
};
