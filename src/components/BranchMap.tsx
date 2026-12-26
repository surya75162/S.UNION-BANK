import { useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
} from '@vis.gl/react-google-maps';
import { ExternalLink, MapPin, Navigation } from 'lucide-react';
import { BRANCH_INFO } from '../lib/branch-info.ts';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '';

export function BranchMap() {
  const [infoOpen, setInfoOpen] = useState(true);
  const [mapLoadError, setMapLoadError] = useState(false);

  if (!MAPS_API_KEY || mapLoadError) {
    return (
      <div className="h-[380px] w-full rounded-xl border border-slate-200 bg-slate-100 flex flex-col items-center justify-center p-8 text-center">
        <MapPin className="w-8 h-8 text-[#0B3D91] mb-3" strokeWidth={1.75} />
        <p className="font-display font-semibold text-slate-900 text-base">
          {BRANCH_INFO.fullName}
        </p>
        <p className="text-sm text-slate-600 mt-1 max-w-sm">
          {BRANCH_INFO.fullAddress}
        </p>
        <p className="font-mono-tabular text-xs text-slate-500 mt-2">
          {BRANCH_INFO.coordinates.lat.toFixed(6)}, {BRANCH_INFO.coordinates.lng.toFixed(6)}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <a
            href={BRANCH_INFO.directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B3D91] rounded-lg hover:bg-[#082D6B] transition-colors whitespace-nowrap shrink-0"
          >
            <Navigation className="w-3.5 h-3.5" />
            Get Directions
          </a>
          <a
            href={BRANCH_INFO.mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open Listing
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[380px] w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
      <APIProvider
        apiKey={MAPS_API_KEY}
        language="en"
        region="IN"
        onError={() => {
          setMapLoadError(true);
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }}
      >
        <GoogleMap
          style={{ width: '100%', height: '100%' }}
          defaultCenter={BRANCH_INFO.coordinates}
          defaultZoom={16}
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          gestureHandling="cooperative"
          streetViewControl={false}
          mapTypeControl={false}
        >
          <AdvancedMarker
            position={BRANCH_INFO.coordinates}
            title={BRANCH_INFO.fullName}
            onClick={() => setInfoOpen((prev) => !prev)}
          >
            <Pin
              background="#0B3D91"
              borderColor="#FFFFFF"
              glyphColor="#FFFFFF"
            />
          </AdvancedMarker>

          {infoOpen && (
            <InfoWindow
              position={BRANCH_INFO.coordinates}
              onCloseClick={() => setInfoOpen(false)}
              headerDisabled
            >
              <div className="p-1.5 max-w-[240px] text-slate-900">
                <p className="font-display font-semibold text-sm leading-snug">
                  Union Bank of India
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Kittane Branch · Main Road, Hassan 573212
                </p>
                <p className="font-mono-tabular text-[11px] text-[#0B3D91] mt-1 font-medium">
                  IFSC: {BRANCH_INFO.ifsc}
                </p>
                <a
                  href={BRANCH_INFO.directionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B3D91] hover:underline mt-2"
                >
                  Directions on Google Maps
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </APIProvider>
    </div>
  );
}
