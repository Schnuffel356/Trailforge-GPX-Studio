import {tr} from './i18n';
import {Project,GPSPoint} from './types';
export function validatePoint(p:GPSPoint){
  if(!Number.isFinite(p.lat)||p.lat< -90||p.lat>90||!Number.isFinite(p.lon)||p.lon< -180||p.lon>180)throw Error(tr("Koordinaten müssen zwischen −90/90° und −180/180° liegen."));
  if(p.ele!==undefined&&!Number.isFinite(p.ele))throw Error(tr("Ungültige Höhe."));
  if(p.time!==undefined&&(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(p.time)||!Number.isFinite(Date.parse(p.time))))throw Error(tr("Zeitstempel muss ISO 8601 mit Zeitzone enthalten, z. B. 2026-11-02T10:00:00Z."));
}
export function validateProject(value:unknown):asserts value is Project{
  if(!value||typeof value!=='object')throw Error(tr("Ungültiges Projekt."));
  const p=value as Project;
  if(typeof p.id!=='string'||typeof p.name!=='string'||!Array.isArray(p.tracks)||!Array.isArray(p.waypoints))throw Error(tr("Ungültige Projektstruktur."));
  const ids=new Set<string>();
  for(const t of p.tracks){
    if(typeof t.id!=='string'||typeof t.name!=='string'||!['track','route'].includes(t.kind)||!Array.isArray(t.segments)||typeof t.color!=='string')throw Error(tr("Ungültige Trackstruktur."));
    if(ids.has(t.id))throw Error(tr("Doppelte Track-ID."));ids.add(t.id);
    for(const seg of t.segments){if(!Array.isArray(seg))throw Error(tr("Ungültiges Segment."));for(const point of seg){if(typeof point.id!=='string')throw Error(tr("Punkt-ID fehlt."));validatePoint(point);}}
  }
  for(const w of p.waypoints)validatePoint(w);
}
