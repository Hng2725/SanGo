import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import { App, Button, Typography, theme } from 'antd';
import { AimOutlined } from '@ant-design/icons';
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

function parsePointsFromSignature(signature: string): [number, number][] {
  if (!signature) return [];
  const pairs: [number, number][] = [];
  for (const entry of signature.split('|')) {
    const colonIndex = entry.lastIndexOf(':');
    if (colonIndex < 0) continue;
    const [latStr, lngStr] = entry.slice(colonIndex + 1).split(',');
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      pairs.push([lat, lng]);
    }
  }
  return pairs;
}

function FitBounds({ signature }: { signature: string }) {
  const map = useMap();
  useEffect(() => {
    const points = parsePointsFromSignature(signature);
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 14);
      return;
    }
    const bounds = L.latLngBounds(points);
    map.fitBounds(bounds, { padding: [50, 50] });
  }, [signature, map]);
  return null;
}

function PanToUserPosition({
  target,
}: {
  target: { lat: number; lng: number; seq: number } | null;
}) {
  const map = useMap();
  useEffect(() => {
    if (!target) return;
    map.setView([target.lat, target.lng], 14);
  }, [target, map]);
  return null;
}

export const VenuesMap: React.FC<VenuesMapProps> = ({ venues, height = 500 }) => {
  const { token } = theme.useToken();
  const { message } = App.useApp();
  const { tx } = useLanguage();
  const [locating, setLocating] = useState(false);
  const [userPosition, setUserPosition] = useState<{ lat: number; lng: number; seq: number } | null>(
    null,
  );

  const validVenues = useMemo(
    () =>
      venues.filter(
        (v): v is typeof v & { latitude: number; longitude: number } =>
          typeof v.latitude === 'number' && typeof v.longitude === 'number',
      ),
    [venues],
  );

  // Chữ ký tọa độ ổn định giúp FitBounds không reset zoom khi component cha re-render cùng danh sách sân
  const coordsSignature = useMemo(
    () => validVenues.map((v) => `${v.slug}:${v.latitude},${v.longitude}`).join('|'),
    [validVenues],
  );

  const initialCenter: [number, number] =
    validVenues.length > 0
      ? [validVenues[0].latitude, validVenues[0].longitude]
      : DEFAULT_VN_CENTER;
  const missingCoordsCount = venues.length - validVenues.length;

  const locateNearMe = () => {
    if (!navigator.geolocation) {
      void message.error(
        tx('Trình duyệt không hỗ trợ định vị', 'Your browser does not support geolocation'),
      );
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserPosition((prev) => ({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          seq: (prev?.seq ?? 0) + 1,
        }));
        setLocating(false);
      },
      () => {
        setLocating(false);
        void message.error(
          tx(
            'Không thể lấy vị trí hiện tại. Vui lòng cấp quyền vị trí.',
            'Could not get your current location. Please allow location access.',
          ),
        );
      },
      { timeout: 10_000 },
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        {missingCoordsCount > 0 ? (
          <Typography.Text type="secondary" style={{ fontSize: 13 }}>
            {tx(
              `Đang hiển thị ${validVenues.length}/${venues.length} cụm sân có tọa độ trên bản đồ (${missingCoordsCount} cụm sân chưa ghim vị trí).`,
              `Showing ${validVenues.length}/${venues.length} venues with coordinates on the map (${missingCoordsCount} without a pinned location).`,
            )}
          </Typography.Text>
        ) : (
          <span />
        )}
        <Button
          size="small"
          icon={<AimOutlined aria-hidden="true" />}
          loading={locating}
          onClick={locateNearMe}
        >
          {tx('Gần tôi', 'Near me')}
        </Button>
      </div>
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
          center={initialCenter}
          zoom={12}
          scrollWheelZoom={false}
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer attribution={MAP_ATTRIBUTION} url={MAP_TILE_URL} />
          <FitBounds signature={coordsSignature} />
          <PanToUserPosition target={userPosition} />
          {userPosition && (
            <CircleMarker
              center={[userPosition.lat, userPosition.lng]}
              radius={8}
              pathOptions={{
                color: token.colorPrimary,
                fillColor: token.colorPrimary,
                fillOpacity: 0.35,
              }}
            >
              <Popup>{tx('Vị trí của bạn', 'Your location')}</Popup>
            </CircleMarker>
          )}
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
