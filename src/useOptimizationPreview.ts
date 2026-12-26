import {useEffect, useState} from 'react';
import {optimizeTrack, type Optimization, type OptimizeOptions} from './optimize';
import type {GPXTrack} from './types';

type Totals = Omit<Optimization, 'track'>;
function summarize(results: Optimization[]): Totals {
  const total: Totals = {originalCount:0, count:0, retained:0, added:0, maxDeviation:0, shortGaps:0, endpointExceptions:0};
  for (const item of results) {
    for (const key of ['originalCount','count','retained','added','shortGaps','endpointExceptions'] as const) total[key] += item[key];
    total.maxDeviation = Math.max(total.maxDeviation, item.maxDeviation);
    if (item.minGap !== undefined) total.minGap = Math.min(total.minGap ?? Infinity, item.minGap);
    if (item.maxGap !== undefined) total.maxGap = Math.max(total.maxGap ?? 0, item.maxGap);
  }
  return total;
}

export function useOptimizationPreview(tracks: GPXTrack[], options: OptimizeOptions) {
  const [preview, setPreview] = useState<{
    tracks: GPXTrack[]; options: OptimizeOptions; results: Optimization[]; totals: Totals; error?: string;
  } | null>(null);
  useEffect(() => {
    if (!tracks.length) {setPreview(null); return;}
    const results: Optimization[] = [];
    let timer: ReturnType<typeof setTimeout>;
    function step() {
      try {
        results.push(optimizeTrack(tracks[results.length], options));
        if (results.length === tracks.length) {
          setPreview({tracks, options, results, totals:summarize(results)});
        } else {
          timer = setTimeout(step, 0);
        }
      } catch (e) {
        setPreview({tracks, options, results:[], totals:summarize([]), error:String(e)});
      }
    }
    if (tracks.length === 1) step();
    else timer = setTimeout(step, 0);
    return () => clearTimeout(timer);
  }, [tracks, options]);
  return preview?.tracks === tracks && preview.options === options ? preview : null;
}
