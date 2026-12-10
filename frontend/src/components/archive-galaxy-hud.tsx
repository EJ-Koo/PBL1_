import { memo, useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Image as SvgImage, Line, Mask, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Color, SRGBColorSpace } from 'three';
import { Text } from '@/components/app-text';
import { GALAXY_IMAGE } from '@/components/archive-galaxy-platform';
import { UIThemePressable as Button } from '@/components/ui-themed';
import { DesignFonts } from '@/constants/ui-design';
import type { ArchiveMotion } from '@/hooks/use-archive-motion';
import { ARCHIVE_QUARTERS } from '@/lib/diary-archive';
import { ARCHIVE_BLOOM_SCALE, DISK, PARALLAX, galaxyOrbits, galaxyPhotoSize, layoutArchiveDust, layoutClusterMist, orbitPoint, planetSwim, type ArchiveGroup, type ArchiveSize, type GalaxyCluster } from '@/lib/archive-galaxy';

const native = Platform.OS !== 'web';
const GuideLine = Animated.createAnimatedComponent(Line);
const GuideDot = Animated.createAnimatedComponent(Circle);

function useFade(value: number, reduced: boolean) {
  const [fade] = useState(() => new Animated.Value(value));
  useEffect(() => {
    if (reduced) { fade.setValue(value); return; }
    const animation = Animated.timing(fade, { toValue: value, duration: 320, easing: Easing.inOut(Easing.quad), useNativeDriver: native });
    animation.start();
    return () => animation.stop();
  }, [fade, reduced, value]);
  return fade;
}

const ClusterMist = memo(function ClusterMist({ clusters }: { clusters: GalaxyCluster[] }) {
  const wisps = useMemo(() => clusters.flatMap(layoutClusterMist), [clusters]);
  return <>
    <Defs><RadialGradient id="cluster-mist" cx="50%" cy="50%" rx="50%" ry="50%">
      <Stop offset="0" stopColor="#c1ccd9" stopOpacity={0.46} />
      <Stop offset="0.38" stopColor="#a0b3c8" stopOpacity={0.26} />
      <Stop offset="0.72" stopColor="#869db8" stopOpacity={0.09} /><Stop offset="1" stopColor="#8095ac" stopOpacity={0} />
    </RadialGradient></Defs>
    {wisps.map((w, i) => <Ellipse key={i} cx={w.x} cy={w.y} rx={w.rx} ry={w.ry} opacity={w.opacity}
      transform={`rotate(${w.rotation} ${w.x} ${w.y})`} fill="url(#cluster-mist)" />)}
  </>;
});

function DustPaths({ paths }: { paths: string[] }) {
  return <>{paths.map((d, i) => d && <Path key={i} d={d} stroke="#d6e5f2" strokeWidth={0.65 + i * 0.49}
    strokeOpacity={0.21 + i * 0.15} strokeLinecap="round" />)}</>;
}

const silver = new Color('#e2ebf7');
const ambient = new Color('#78899e');
const hex = (c: Color) => '#' + c.getHexString();

// The no-GL renderer uses the same real bodies, depths and bloom footprint.
function FallbackBodies({ cluster, clear, size, seconds, strength }: {
  cluster: GalaxyCluster; clear: boolean; size: ArchiveSize; seconds: number; strength: number;
}) {
  const bodies = useMemo(() => cluster.planets.map((p, i) => {
    const id = `map-${cluster.group.id}-${i}-${Number(clear)}`;
    const haze = clear ? 0.18 : 1;
    const color = new Color(p.entry.planet.base_color);
    const { h, s, l } = color.getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
    color.setHSL(h, s * (1 - (0.35 - p.depth * 0.1) * haze), l, SRGBColorSpace);
    color.lerp(ambient, 0.09 * haze).multiplyScalar(1 - (0.28 - 0.20 * p.depth) * haze);
    const glow = hex(color.clone().lerp(silver, 0.52)), base = hex(color);
    return <G key={p.entry.id}>
      <Defs><RadialGradient id={id} cx="50%" cy="50%" rx="50%" ry="50%">
        <Stop offset="0" stopColor={p.stellar ? base : glow} stopOpacity={p.stellar ? 0.93 : 0.22} />
        <Stop offset="0.35" stopColor={glow} stopOpacity={p.stellar ? 0.32 : 0.14} />
        <Stop offset="0.7" stopColor={glow} stopOpacity={0.034} /><Stop offset="1" stopColor={glow} stopOpacity={0} />
      </RadialGradient>
      {!p.stellar && <RadialGradient id={id + '-body'} cx="34%" cy="32%" rx="73%" ry="73%">
        <Stop offset="0" stopColor={hex(color.clone().lerp(silver, 0.28))} />
        <Stop offset="0.5" stopColor={base} /><Stop offset="1" stopColor={hex(color.clone().multiplyScalar(0.32))} />
      </RadialGradient>}</Defs>
      <Circle cx={p.x} cy={p.y} r={p.radius * ARCHIVE_BLOOM_SCALE} fill={`url(#${id})`} />
      {!p.stellar && <Circle cx={p.x} cy={p.y} r={p.radius} fill={`url(#${id}-body)`} />}
      {!p.stellar && (p.entry.planet.ring.visible || p.entry.effect === 'celestial_ring') && <Ellipse cx={p.x} cy={p.y}
        rx={p.radius * 1.7} ry={p.radius * 0.32} fill="none" stroke={p.entry.planet.ring.color ?? base} strokeOpacity={clear ? 0.76 : 0.51} />}
    </G>;
  }), [cluster, clear]);
  return <Svg width={size.width} height={size.height}>{bodies.map((body, i) => {
    const p = cluster.planets[i], drift = planetSwim({ x: 0, y: 0 }, p.swim, seconds, strength);
    return <G key={p.entry.id} transform={`translate(${drift.x} ${drift.y})`}>{body}</G>;
  })}</Svg>;
}

function FallbackCluster({ cluster, size, hover, reduced, seconds, strength }: {
  cluster: GalaxyCluster; size: ArchiveSize; hover: number | null; reduced: boolean; seconds: number; strength: number;
}) {
  const focus = useFade(hover === cluster.group.quarter ? 1 : 0, reduced);
  const dim = useFade(hover !== null && hover !== cluster.group.quarter ? 0.71 : 1, reduced);
  return <Animated.View style={[StyleSheet.absoluteFill, { opacity: dim }]}>
    <FallbackBodies cluster={cluster} clear={false} size={size} seconds={seconds} strength={strength} />
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: focus }]}><FallbackBodies cluster={cluster} clear size={size} seconds={seconds} strength={strength} /></Animated.View>
  </Animated.View>;
}

type BackdropProps = {
  size: ArchiveSize; clusters: GalaxyCluster[]; hover: number | null; reduced: boolean; moving: boolean; motion: ArchiveMotion;
};

// In the absence of GL, batch orbital grains into three SVG strokes and refresh
// only this decorative layer at 12 Hz. The HUD and archive stay independent.
function FallbackSky({ size, clusters, hover, reduced, moving, motion }: BackdropProps) {
  const [pose, setPose] = useState({ seconds: 0, x: 0, y: 0, strength: 0 });
  useEffect(() => {
    if (reduced || !moving) return;
    let last: number | undefined, painted = 0, id: number;
    const tick = (now: number) => {
      if (last !== undefined) motion.step((now - last) / 1000);
      last = now;
      if (now - painted >= 1000 / 12) {
        const { seconds, x, y, strength } = motion.frame.current;
        setPose({ seconds, x, y, strength });
        painted = now;
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [motion, moving, reduced]);
  const { seconds } = pose;
  const photo = useMemo(() => galaxyPhotoSize(size), [size]);
  const grains = useMemo(() => galaxyOrbits(size.width < 700 ? 85 : 200), [size.width]);
  const orbits = ['', '', ''];
  for (const p of grains) {
    const { x, y } = orbitPoint(p, seconds, photo, size);
    orbits[p.tint < 0.22 ? 0 : p.tint > 0.82 ? 2 : 1] += `M${x.toFixed(1)} ${y.toFixed(1)}h0.1`;
  }
  const dust = useMemo(() => {
    const layers = [['', '', ''], ['', '', ''], ['', '', '']];
    for (const { x, y, z, weight } of layoutArchiveDust(clusters, size)) {
      layers[z < -1.50 ? 0 : z > 0.64 ? 2 : 1][Math.floor(weight * 3)] += `M${x.toFixed(1)} ${y.toFixed(1)}h0.1`;
    }
    return layers;
  }, [clusters, size]);
  const svgSize = { width: size.width, height: size.height };
  const px = reduced ? 0 : pose.x, py = reduced ? 0 : pose.y;
  const shift = (depth: number) => `translate(${px * depth} ${py * depth})`;
  const core = (DISK.coreV - 0.5) * photo.height;
  const cx = size.width / 2 - Math.sin(photo.rotation) * core + px * PARALLAX.photo;
  const cy = size.height / 2 - Math.cos(photo.rotation) * core + py * PARALLAX.photo;
  return <>
    <Svg {...svgSize} style={StyleSheet.absoluteFill}>
      <Defs><RadialGradient id="core-light" cx="50%" cy="50%" rx="50%" ry="50%">
        <Stop offset="0" stopColor="#fff3df" /><Stop offset="1" stopColor="#fff3df" stopOpacity={0} />
      </RadialGradient></Defs>
      <Ellipse cx={cx} cy={cy} rx={photo.width * 0.09} ry={photo.width * 0.025}
        transform={`rotate(${-(DISK.tilt + photo.rotation) * 180 / Math.PI} ${cx} ${cy})`} fill="url(#core-light)"
        opacity={0.04 + 0.035 * Math.sin(2 * Math.PI * seconds / DISK.pulsePeriod)} />
      <G transform={shift(PARALLAX.sky)}><DustPaths paths={dust[0]} /></G>
      <G transform={shift(PARALLAX.dust)}><ClusterMist clusters={clusters} /><DustPaths paths={dust[1]} />
        {orbits.map((d, i) => <Path key={i} d={d} stroke={['#c7ddff', '#e9eff8', '#fff0d8'][i]} strokeWidth={1.1}
          strokeLinecap="round" strokeOpacity={0.44 + 0.09 * Math.sin(seconds * (0.6 + i * 0.17) + i * 2)} />)}</G>
    </Svg>
    <Animated.View style={[StyleSheet.absoluteFill, { transform: motion.offset.getTranslateTransform() }]}>
      {clusters.map(c => <FallbackCluster key={c.group.id} cluster={c} size={size} hover={hover} reduced={reduced} seconds={seconds} strength={reduced ? 0 : pose.strength} />)}
    </Animated.View>
    <Svg {...svgSize} style={StyleSheet.absoluteFill}><G transform={shift(PARALLAX.dust)}><DustPaths paths={dust[2]} /></G></Svg>
  </>;
}

export function GalaxyBackdrop({ size, clusters, active, hover, flight, reduced, moving, simplePlanets, motion }: BackdropProps & {
  active?: GalaxyCluster; flight: Animated.Value; simplePlanets: boolean;
}) {
  const { width, height } = size;
  const dim = useFade(hover === null ? 1 : 0.76, reduced);
  const shift = useMemo(() => [
    { translateX: Animated.multiply(motion.offset.x, PARALLAX.photo / PARALLAX.planets) },
    { translateY: Animated.multiply(motion.offset.y, PARALLAX.photo / PARALLAX.planets) },
  ], [motion.offset]);
  const pan = (v: number) => flight.interpolate({ inputRange: [0, 0.15, 0.8, 1], outputRange: [0, 0, v, v], extrapolate: 'clamp' });
  const { width: imgW, height: imgH, rotation } = galaxyPhotoSize(size);
  const x = (width - imgW) / 2, y = (height - imgH) / 2;
  return <Animated.View pointerEvents="none" aria-hidden style={[StyleSheet.absoluteFill, {
    opacity: flight.interpolate({ inputRange: [0, 0.27, 0.94, 1], outputRange: [1, 1, 0, 0] }),
    transform: [{ translateX: pan((width / 2 - (active?.cx ?? width / 2)) * 1.65) },
      { translateY: pan((height / 2 - (active?.cy ?? height / 2)) * 1.65) },
      { scale: flight.interpolate({ inputRange: [0, 1], outputRange: [1, 2.25] }) }],
  }]}>
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: dim, transform: shift }]}>
      <Svg width={width} height={height}>
        <Defs>
          <RadialGradient id="galaxy-edge" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset={DISK.featherStart} stopColor="white" /><Stop offset="1" stopColor="black" />
          </RadialGradient>
          <Mask id="galaxy-mask" maskUnits="userSpaceOnUse" x={x} y={y} width={imgW} height={imgH}>
            <Rect x={x} y={y} width={imgW} height={imgH} fill="url(#galaxy-edge)" />
          </Mask>
        </Defs>
        <G rotation={-rotation * 180 / Math.PI} originX={width / 2} originY={height / 2}>
          <SvgImage href={GALAXY_IMAGE} x={x} y={y} width={imgW} height={imgH} mask="url(#galaxy-mask)" preserveAspectRatio="xMidYMid slice" />
        </G>
      </Svg>
    </Animated.View>
    {simplePlanets && <FallbackSky size={size} clusters={clusters} hover={hover} reduced={reduced} moving={moving} motion={motion} />}
  </Animated.View>;
}

type HudProps = { size: ArchiveSize; hover: number | null; onHover: (quarter: number | null) => void; onSelect: (group: ArchiveGroup) => void; reduced: boolean; motion: ArchiveMotion };

export function ClusterLabel({ cluster, size: { width, height }, hover, onHover, onSelect, reduced, motion }: HudProps & { cluster: GalaxyCluster }) {
  const { group, left, top, cx, cy, rx, ry } = cluster;
  const { label, range } = ARCHIVE_QUARTERS[group.quarter - 1];
  const narrow = width < 700;
  const labelW = narrow ? Math.min(width * 0.42, 150) : Math.min(222, Math.max(158, width * 0.15));
  const inset = narrow ? Math.max(8, width * 0.039) : width * 0.052;
  const labelH = narrow ? 66 : 77;
  const x = left ? inset : width - inset - labelW;
  const labelCenter = height * (top ? (narrow ? 0.175 : 0.16) : (left ? 0.835 : 0.805));
  const y = Math.max(top ? (height < 330 ? 14 : 46) : 0, Math.min(height - labelH - 27, labelCenter - labelH / 2));
  const edgeX = narrow ? x + labelW * (left ? 0.45 : 0.55) : left ? x + labelW : x;
  const edgeY = narrow ? (top ? y + labelH : y) : y + labelH * 0.45;
  const markerX = cx + (left ? -1 : 1) * rx * 0.32, markerY = cy + (top ? -1 : 1) * ry * 0.24;
  const elbowX = narrow ? edgeX : edgeX + (markerX - edgeX) * 0.35;
  const elbowY = narrow ? edgeY + (top ? 1 : -1) * Math.min(14, height * 0.023) : edgeY;
  const tip = useMemo(() => ({ x: Animated.add(motion.offset.x, markerX), y: Animated.add(motion.offset.y, markerY) }), [motion.offset, markerX, markerY]);
  const active = hover === group.quarter;
  const brightness = useFade(active ? 1 : group.locked ? 0.38 : !group.entries.length ? 0.61 : hover !== null ? 0.62 : 0.93, reduced);
  const bracket = useFade(active ? 1 : 0, reduced);
  const buttonProps = {
    disabled: group.locked,
    onHoverIn: () => { if (!group.locked) onHover(group.quarter); }, onHoverOut: () => onHover(null),
    onFocus: () => { if (!group.locked) onHover(group.quarter); }, onBlur: () => onHover(null), onPress: () => onSelect(group),
  };
  const hitW = Math.max(48, cluster.arm.major * 2.16), hitH = Math.max(44, cluster.arm.minor * 2.18);
  const guide = (strong: boolean) => <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none" accessible={false}>
    <Path d={`M${edgeX} ${edgeY} L${elbowX} ${elbowY}`} fill="none" stroke="#f0f2f5" strokeWidth={strong ? 1.5 : 0.9} />
    <GuideLine x1={elbowX} y1={elbowY} x2={tip.x} y2={tip.y} stroke="#f0f2f5" strokeWidth={strong ? 1.5 : 0.9} />
    <GuideDot cx={tip.x} cy={tip.y} r={narrow ? 3.4 : 4.3} fill="#0b0c10" stroke="#f2f4f8" strokeWidth={strong ? 1.8 : 1.1} />
    <GuideDot cx={tip.x} cy={tip.y} r={strong ? 1.65 : 1.15} fill="#fff" />
  </Svg>;
  return <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { opacity: brightness }]}>
    {guide(false)}
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: bracket }]}>{guide(true)}</Animated.View>
    <Animated.View pointerEvents="box-none" style={{ position: 'absolute', left: cx - hitW / 2,
      top: cy - hitH / 2, width: hitW, height: hitH, transform: motion.offset.getTranslateTransform() }}>
      <Button {...buttonProps} accessible={false} tabIndex={-1} aria-hidden style={[StyleSheet.absoluteFill, {
        borderRadius: '50%', transform: [{ rotate: `${-cluster.arm.angle}rad` }] }]} />
    </Animated.View>
    <Button {...buttonProps} accessibilityRole="button" accessibilityState={{ disabled: group.locked }}
      accessibilityLabel={`${group.year} ${label}, ${range}, 기록 ${group.entries.length}개${group.locked ? ', 잠김' : ''}`}
      accessibilityHint={group.locked ? `${range.slice(0, 5)}부터 열려요.` : '계절의 우주 열기'}
      style={{ position: 'absolute', left: x, top: y, width: labelW, height: labelH, justifyContent: 'center', paddingHorizontal: narrow ? 9 : 14 }}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: bracket }]}>
        <Svg width={labelW} height={labelH}><Path d={`M1 11V1H13 M${labelW - 13} 1H${labelW - 1}V11 M1 ${labelH - 11}V${labelH - 1}H13 M${labelW - 13} ${labelH - 1}H${labelW - 1}V${labelH - 11}`}
          fill="none" stroke="#fff" strokeWidth={1.4} /></Svg>
      </Animated.View>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.name, { fontSize: narrow ? 16 : Math.min(24, width * 0.0165) }]}>{label} ›</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.meta, { fontSize: narrow ? 10 : 11 }]}>{range}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={styles.count}>{group.entries.length} ENTRIES{group.locked ? ' · LOCKED' : ''}</Text>
    </Button>
  </Animated.View>;
}

export function StarTotal({ count, narrow }: { count: number; narrow: boolean }) {
  const w = narrow ? 58 : 140;
  return <View pointerEvents="none" accessible accessibilityLabel={`연간 기록 ${count}개`} style={styles.total}>
    <Svg width={w} height={12}><Path d={`M0 10H${w - 9}L${w - 1} 2`} fill="none" stroke="#bfc5cf" /></Svg>
    <Text style={[styles.totalText, { fontSize: narrow ? 14 : 19 }]}>{count} STARS</Text>
    <Svg width={w} height={12}><Path d={`M1 2L9 10H${w}`} fill="none" stroke="#bfc5cf" /></Svg>
  </View>;
}

const styles = StyleSheet.create({
  name: { color: '#fff', fontFamily: DesignFonts.bold, letterSpacing: 1.3 },
  meta: { color: '#e5e8ed', letterSpacing: 1, marginTop: 4 },
  count: { color: '#c6ccd5', fontSize: 10, letterSpacing: 1.2, marginTop: 1 },
  total: { position: 'absolute', bottom: '3%', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 15 },
  totalText: { color: '#f5f5f5', fontFamily: DesignFonts.bold, letterSpacing: 1.6 },
});
