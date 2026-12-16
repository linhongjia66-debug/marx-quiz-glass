import React, { useEffect, useId, useRef } from 'react';
import { registerGlassFilter, unregisterGlassFilter } from '../utils/liquidGlass';

interface GlassSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  radius?: number;
  bezel?: number;
  variant?: 'card' | 'pill';
  refractionEnabled?: boolean;
  intensity?: 'subtle' | 'regular' | 'vivid';
  as?: 'div' | 'section' | 'header' | 'nav' | 'footer';
}

export const GlassSurface: React.FC<GlassSurfaceProps> = ({
  radius = 28,
  bezel = 22,
  variant = 'pill',
  refractionEnabled = true,
  intensity = 'regular',
  as = 'div',
  className = '',
  style,
  children,
  ...rest
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const reactId = useId().replace(/:/g, '');
  const filterId = `lg-${reactId}`;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (!refractionEnabled) {
      el.style.removeProperty('--lg-backdrop');
      unregisterGlassFilter(filterId);
      return;
    }

    let timer: number | undefined;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 24 || rect.height < 24) return;
      const backdropUrl = registerGlassFilter({
        id: filterId,
        width: rect.width,
        height: rect.height,
        radius,
        bezel,
        intensity,
      });
      if (backdropUrl) {
        el.style.setProperty('--lg-backdrop', backdropUrl);
      }
    };

    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(update, 60);
    };

    const raf = requestAnimationFrame(update);
    const ro = new ResizeObserver(schedule);
    ro.observe(el);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      ro.disconnect();
      unregisterGlassFilter(filterId);
    };
  }, [filterId, radius, bezel, refractionEnabled, intensity]);

  const Component = as;
  const classes = `lg-surface ${variant === 'card' ? 'lg-card' : 'lg-pill'} ${className}`.trim();

  return (
    <Component ref={ref as React.Ref<never>} className={classes} style={style} {...rest}>
      {children}
    </Component>
  );
};
