/** MuseCanvas local deterministic audio analysis protocol, v1. */
export const ANALYSIS_VERSION = 1;
export const ANALYSIS_RATE = 24_000;
export const FFT_SIZE = 2048;
export const HOP_SIZE = 480;
export const FRAME_STEP = HOP_SIZE / ANALYSIS_RATE;
export const FRAME_CHANNELS = ['energy','low','mid','high','onset','beatPulse'] as const;
export const SPECTRUM_MIN_HZ = 40;
export const SPECTRUM_MAX_HZ = 10_000;
export const SILENCE_RMS = 0.0003; // approximately -70.5 dBFS; avoid amplifying digital noise
export const MAX_ANALYSIS_SECONDS = 600;
export const MAX_AUDIO_BYTES = 100 * 1024 * 1024;
export const MAX_PCM_BYTES = 240 * 1024 * 1024;
