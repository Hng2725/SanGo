import React, { useEffect, useMemo } from 'react';
import { Link } from 'react-router';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import { Typography, theme } from 'antd';
import L from 'leaflet';
import type { VenueCardDto } from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { formatCurrency } from '@/common/utils/format';
import {
  DEFAULT_VN_CENTER,
  MAP_ATTRIBUTION,
  MAP_MARKER_ICON,
  MAP_TILE_URL,
} from '../leaflet-setup';

export interface VenuesMapProps {
  venues: Pick<VenueCardDto, 'slug' | 'name' | 'latitude' | 'longitude' | 'minPricePerHour'>[];
  height?: number;
}

function FitBounds({
  points,
}: {
  points: { lat: number; lng: number }[];
}) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView([points[0].lat, points[0].lng], 14);
      return;
    }
    const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng]));
    map.fitBounds(bounds, { padding: [50, 50] });
  }, [points, map]);
  return null;
}

export const VenuesMap: React.FC<VenuesMapProps> = ({ venues, height = 500 }) => {
  const { token } = theme.useToken();
  const { tx } = useLanguage();

  // Memo danh sách sân có tọa độ và mảng points để FitBounds không reset zoom mỗi lần component cha re-render
  const validVenues = useMemo(
    () =>
      venues.filter(
        (v): v is typeof v & { latitude: number; longitude: number } =>
          typeof v.latitude === 'number' && typeof v.longitude === 'number',
      ),
    [venues],
  );

  const points = useMemo(
    () => validVenues.map((v) => ({ lat: v.latitude, lng: v.longitude })),
    [validVenues],
  );
  const missingCoordsCount = venues.length - validVenues.length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {missingCoordsCount > 0 && (
        <Typography.Text type="secondary" style={{ fontSize: 13 }}>
          Đang hiển thị {validVenues.length}/{venues.length} cụm sân có tọa độ trên bản đồ (
          {missingCoordsCount} cụm sân chưa ghim vị trí).
        </Typography.Text>
      )}
      <div
        style={{
          height,
          width: '100%',
          borderRadius: token.borderRadius,
          overflow: 'hidden',
          border: `1px solid ${token.colorBorder}`,
        }}
      >
      <MapContainer
        center={points.length > 0 ? [points[0].lat, points[0].lng] : DEFAULT_VN_CENTER}
        zoom={12}
        scrollWheelZoom={false}
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer attribution={MAP_ATTRIBUTION} url={MAP_TILE_URL} />
        <FitBounds points={points} />
        {validVenues.map((venue) => (
          <Marker key={venue.slug} icon={MAP_MARKER_ICON} position={[venue.latitude, venue.longitude]}>
            <Popup>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <Link to={`/venues/${venue.slug}`} style={{ fontWeight: 600 }}>
                  {venue.name}
                </Link>
                {venue.minPricePerHour != null && (
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {tx(
                      `Từ ${formatCurrency(venue.minPricePerHour)}/giờ`,
                      `From ${formatCurrency(venue.minPricePerHour)}/hr`,
                    )}
                  </Typography.Text>
                )}
              </div>
            </Popup>
          </Marker>
        ))}
        </MapContainer>
      </div>
    </div>
  );
};

export default VenuesMap;
