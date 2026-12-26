import L from 'leaflet';
import type {MapStyle} from './types';

const bkgAttribution = 'Kartendarstellung: © <a href="https://www.bkg.bund.de">BKG</a> ' + new Date().getFullYear() + ' <a href="https://www.govdata.de/dl-de/by-2-0">dl-de/by-2-0</a> · <a href="https://sgx.geodatenzentrum.de/web_public/gdz/datenquellen/datenquellen_topplusopen.html">Datenquellen</a>';
const terrestrisAttribution = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, © Natural Earth Data, © GEBCO Bathymetric Compilation Group 2019, © <a href="https://terrestris.de/produkte/freier-osm-wms/">terrestris</a>';

export function createMapLayer(style: MapStyle): L.TileLayer {
  const options = {maxZoom: 20, updateWhenIdle: true, keepBuffer: 1};
  if (style === 'topo') {
    return L.tileLayer('https://sgx.geodatenzentrum.de/wmts_topplus_open/tile/1.0.0/web/default/WEBMERCATOR/{z}/{y}/{x}.png', {
      ...options, maxNativeZoom: 18, attribution: bkgAttribution
    });
  }
  return L.tileLayer.wms('https://ows.terrestris.de/osm/service', {
    ...options, layers: style === 'osm' ? 'OSM-WMS' : 'TOPO-OSM-WMS',
    version: '1.1.1', format: 'image/png', maxNativeZoom: 14,
    attribution: terrestrisAttribution
  });
}
