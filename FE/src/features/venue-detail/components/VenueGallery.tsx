import { useRef, useState, type KeyboardEvent } from 'react';
import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { Button, Carousel, Image, theme, type CarouselRef } from 'antd';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useMediaQuery } from '@/common/hooks/useMediaQuery';
import { VENUE_PLACEHOLDER_IMAGE } from '@/features/owner-venues';
import styles from './VenueGallery.module.css';

interface VenueGalleryProps {
  venueName: string;
  imageUrls: readonly string[];
}

export function VenueGallery({ venueName, imageUrls }: VenueGalleryProps) {
  const { token } = theme.useToken();
  const { tx } = useLanguage();
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const carousel = useRef<CarouselRef>(null);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const images = imageUrls.length > 0 ? imageUrls : [VENUE_PLACEHOLDER_IMAGE];
  const hasMultipleImages = images.length > 1;
  const atFirstImage = activeImageIndex === 0;
  const atLastImage = activeImageIndex === images.length - 1;

  const previous = () => {
    if (!atFirstImage) carousel.current?.prev();
  };

  const next = () => {
    if (!atLastImage) carousel.current?.next();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!(event.target instanceof HTMLButtonElement) || !event.currentTarget.contains(event.target)) return;

    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      previous();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      next();
    }
  };

  return (
    <section
      aria-label={tx('Thư viện ảnh', 'Photo gallery')}
      className={styles.gallery}
      onKeyDown={handleKeyDown}
    >
      <div
        className={styles.frame}
        style={{ background: token.colorFillAlter, borderRadius: token.borderRadiusLG }}
      >
        <Carousel
          ref={carousel}
          dots={false}
          infinite={false}
          accessibility={false}
          cssEase={token.motionEaseOut}
          speed={reducedMotion ? 0 : 200}
          useCSS={!reducedMotion}
          beforeChange={(_, index) => setActiveImageIndex(index)}
        >
          {images.map((src, index) => (
            <div key={`${src}-${index}`}>
              <Image
                src={src}
                fallback={VENUE_PLACEHOLDER_IMAGE}
                alt={
                  hasMultipleImages
                    ? tx(`Ảnh ${index + 1} của ${venueName}`, `Photo ${index + 1} of ${venueName}`)
                    : venueName
                }
                width={800}
                height={380}
                loading="lazy"
                tabIndex={index === activeImageIndex ? 0 : -1}
                styles={{ root: { display: 'block', width: '100%' }, image: { objectFit: 'cover' } }}
              />
            </div>
          ))}
        </Carousel>

        {hasMultipleImages && (
          <>
            <Button
              aria-label={tx('Ảnh trước', 'Previous photo')}
              aria-disabled={atFirstImage}
              size="large"
              icon={<LeftOutlined />}
              className={`${styles.arrow} ${styles.previous}`}
              onClick={previous}
            />
            <Button
              aria-label={tx('Ảnh kế tiếp', 'Next photo')}
              aria-disabled={atLastImage}
              size="large"
              icon={<RightOutlined />}
              className={`${styles.arrow} ${styles.next}`}
              onClick={next}
            />
          </>
        )}
      </div>

      {hasMultipleImages && (
        <div className={styles.thumbnails}>
          {images.map((src, index) => (
            <button
              key={`${src}-${index}`}
              type="button"
              aria-label={tx(`Chọn ảnh ${index + 1}`, `Select photo ${index + 1}`)}
              aria-pressed={index === activeImageIndex}
              className={styles.thumbnail}
              style={{ borderRadius: token.borderRadiusSM }}
              onClick={() => carousel.current?.goTo(index)}
            >
              <img
                src={src}
                alt=""
                loading="lazy"
                width={72}
                height={52}
                onError={(event) => {
                  if (event.currentTarget.src !== VENUE_PLACEHOLDER_IMAGE) {
                    event.currentTarget.src = VENUE_PLACEHOLDER_IMAGE;
                  }
                }}
              />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
