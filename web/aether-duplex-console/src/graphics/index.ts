export {
  AtelierSoftboxPMREM,
  ObsidianLabPMREM,
  type StudioPmremRig,
} from './proceduralPmrem';

export {
  DisposableRegistry,
  createItalianTravertinePbr,
  createArchitecturalWoodPbr,
  createBrushedMetalPbr,
  createOpticalBreadboardPbr,
  createAcousticFoamPbr,
  type DisposableResource,
  type PbrTextureStack,
} from './proceduralPbrFoundry';

export {
  createAcousticDuplexWaveMaterial,
  createBargeInCancellationPlaneMaterial,
  createCardioidPickupFieldMaterial,
  createJitterBufferCutawayMaterial,
  createOpusPacketConduitMaterial,
  createMelBarGlassMaterial,
} from './duplexShaderLibrary';

export {
  detectRenderTier,
  isIntegratedGpuRenderer,
  shouldEnableLazyBloom,
  createScratchPool,
  clampDeltaTime,
  computeHeroLineOfSight,
  inspectSceneTelemetry,
  publishStageMetrics,
  StudioStageRuntime,
  type RenderTier,
  type TvtStageMetrics,
  type StageScratchPool,
  type StudioStageRuntimeOptions,
  type StageFrameCallback,
} from './studioStageRuntime';

export {
  projectWorldToViewport,
  SectionPlaneController,
  type Vec3Tuple,
  type ProjectedPoint2D,
} from './spatialToolsOverlay';

export {
  applyWorldBoxUVs,
  createFacetedCrystalGeometry,
  createQueryBeaconFinialGeometry,
  createContactShadowTexture,
} from './geometryUtils';
