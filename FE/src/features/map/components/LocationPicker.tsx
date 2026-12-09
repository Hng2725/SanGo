import React, { useEffect, useMemo, useRef, useState } from 'react';
import { App, Button, Space, Typography, theme } from 'antd';
import { AimOutlined } from '@ant-design/icons';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import type { Marker as LeafletMarker } from 'leaflet';
import { useLanguage } from '@/common/contexts/LanguageContext';
import {
  DEFAULT_VN_CENTER,
  MAP_ATTRIBUTION,
  MAP_MARKER_ICON,
  MAP_TILE_URL,
} from '../leaflet-setup';

export interface LocationPickerProps {
  value?: { lat: number; lng: number } | null;
  onChange?: (v: { lat: number; lng: number }) => void;
  height?: number;
}

function MapClickHandler({ onChange }: { onChange?: (v: { lat: number; lng: number }) => void }) {
  useMapEvents({
    click(e) {
      onChange?.({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });
  return null;
}

function PanToLocation({ center }: { center?: { lat: number; lng: number } | null }) {
  const map = useMap();
  const lat = center?.lat;
  const lng = center?.lng;
  useEffect(() => {
    if (typeof lat === 'number' && typeof lng === 'number') {
      map.setView([lat, lng], map.getZoom());
    }
  }, [lat, lng, map]);
  return null;
}

export const LocationPicker: React.FC<LocationPickerProps> = ({
  value,
  onChange,
  height = 360,
}) => {
  const { token } = theme.useToken();
  const { message } = App.useApp();
  const { tx } = useLanguage();
  const [locating, setLocating] = useState(false);
  const markerRef = useRef<LeafletMarker>(null);

  const markerPosition: [number, number] | null = useMemo(() => {
    if (value && typeof value.lat === 'number' && typeof value.lng === 'number') {
      return [value.lat, value.lng];
    }
    return null;
  }, [value]);

  const handleGetCurrentLocation = () => {
    if (!navigator.geolocation) {
      message.error(
        tx('Trình duyệt không hỗ trợ định vị', 'Your browser does not support geolocation'),
      );
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        onChange?.(next);
        message.success(tx('Đã lấy vị trí hiện tại', 'Current location retrieved'));
        setLocating(false);
      },
      () => {
        setLocating(false);
        message.error(
          tx(
            'Không thể lấy vị trí hiện tại. Vui lòng cấp quyền vị trí.',
            'Could not get your current location. Please allow location access.',
          ),
        );
      },
      { timeout: 10_000 },
    );
  };

  const markerEventHandlers = useMemo(
    () => ({
      dragend() {
        const marker = markerRef.current;
        if (marker) {
          const latlng = marker.getLatLng();
          onChange?.({ lat: latlng.lat, lng: latlng.lng });
        }
      },
    }),
    [onChange],
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <Space orientation="horizontal" style={{ justifyContent: 'space-between', width: '100%' }}>
        <Typography.Text type="secondary" style={{ fontSize: 13 }}>
          {markerPosition
            ? tx(
                `Tọa độ: ${markerPosition[0].toFixed(5)}, ${markerPosition[1].toFixed(5)}`,
                `Coordinates: ${markerPosition[0].toFixed(5)}, ${markerPosition[1].toFixed(5)}`,
              )
            : tx(
                'Click trên bản đồ hoặc bấm nút để chọn vị trí',
                'Click on the map or press the button to select a location',
              )}
        </Typography.Text>
        <Button
          size="small"
          icon={<AimOutlined />}
          loading={locating}
          onClick={handleGetCurrentLocation}
        >
          {tx('Dùng vị trí hiện tại', 'Use current location')}
        </Button>
      </Space>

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
          center={markerPosition ?? DEFAULT_VN_CENTER}
          zoom={14}
          scrollWheelZoom={false}
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer attribution={MAP_ATTRIBUTION} url={MAP_TILE_URL} />
          <MapClickHandler onChange={onChange} />
          {markerPosition && (
            <>
              <PanToLocation center={value} />
              <Marker
                ref={markerRef}
                draggable
                eventHandlers={markerEventHandlers}
                icon={MAP_MARKER_ICON}
                position={markerPosition}
              />
            </>
          )}
        </MapContainer>
      </div>
    </div>
  );
};

export default LocationPicker;
