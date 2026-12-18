import { PianoLayerId, PianoLayerParams, PianoState, PianoCategory } from '../types/nord';

export function extractPianoLayerParams(p: PianoState): PianoLayerParams {
  return {
    category: p.category,
    modelName: p.modelName,
    timbre: p.timbre,
  };
}

export function resolvePianoLayer(p: PianoState, id: PianoLayerId): PianoLayerParams {
  const active = p.activeLayer ?? 'A';
  if (id === active) {
    return extractPianoLayerParams(p);
  }
  const stored = p.layers?.[id];
  if (stored) {
    return {
      category: stored.category,
      modelName: stored.modelName,
      timbre: stored.timbre,
    };
  }
  return {
    category: p.category,
    modelName: '',
    timbre: p.timbre,
  };
}

export function switchPianoActiveLayer(p: PianoState, nextId: PianoLayerId): PianoState {
  const currActive = p.activeLayer ?? 'A';
  if (currActive === nextId && p.layers?.[nextId]) {
    return p;
  }
  const savedCurr = extractPianoLayerParams(p);
  const nextParams = resolvePianoLayer(p, nextId);
  return {
    ...p,
    ...nextParams,
    activeLayer: nextId,
    layers: {
      ...(p.layers ?? {}),
      [currActive]: savedCurr,
      [nextId]: nextParams,
    },
  };
}

export function patchPianoState(p: PianoState, patch: Partial<PianoState>): PianoState {
  const active = p.activeLayer ?? 'A';
  if (patch.activeLayer && patch.activeLayer !== active && !patch.layers) {
    const switched = switchPianoActiveLayer(p, patch.activeLayer);
    const { activeLayer: _ignore, ...rest } = patch;
    if (Object.keys(rest).length === 0) return switched;
    const merged: PianoState = { ...switched, ...rest };
    return {
      ...merged,
      layers: {
        ...(switched.layers ?? {}),
        [patch.activeLayer]: extractPianoLayerParams(merged),
      },
    };
  }
  const next: PianoState = { ...p, ...patch };
  return {
    ...next,
    activeLayer: active,
    layers: {
      ...(p.layers ?? {}),
      [active]: extractPianoLayerParams(next),
    },
  };
}

export function applyTimbreToPianoLayer(
  p: PianoState,
  targetId: PianoLayerId,
  category: PianoCategory,
  modelName: string
): PianoState {
  const switched = switchPianoActiveLayer(p, targetId);
  const layerEnablePatch: Partial<PianoState> =
    targetId === 'A' ? { layerA: true } : { layerB: true };
  return patchPianoState(switched, {
    enabled: true,
    ...layerEnablePatch,
    category,
    modelName,
  });
}
