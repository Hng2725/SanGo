import { screen } from '@testing-library/react';
import markerUrl from 'leaflet/dist/images/marker-icon.png';
import shadowUrl from 'leaflet/dist/images/marker-shadow.png';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/test-utils';
import { VenueMap } from '../components/VenueMap';

describe('VenueMap', () => {
  it('dùng URL ảnh đã đóng gói cho ghim và bóng trên bản đồ', () => {
    const leafletStyles = document.createElement('style');
    leafletStyles.textContent = `
      .leaflet-default-icon-path {
        background-image: url('/node_modules/leaflet/dist/images/marker-icon.png');
      }
    `;
    document.head.append(leafletStyles);

    try {
      const { container } = renderWithProviders(
        <VenueMap latitude={10.7769} longitude={106.7009} name="Sân thử nghiệm" />,
      );

      expect(screen.getByRole('button', { name: 'Marker' })).toHaveAttribute('src', markerUrl);
      expect(container.querySelector('img.leaflet-marker-shadow')).toHaveAttribute('src', shadowUrl);
    } finally {
      leafletStyles.remove();
    }
  });
});
