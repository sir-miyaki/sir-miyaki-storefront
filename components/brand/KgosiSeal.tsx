// Kgosi seal logo: polished metal ring, KGOSI engraved in a domed forest
// centre, faceted crown on top. From the "Bone and Forest" brand mockup.
// In the owner dashboard the seal takes the store's colours (TH-overview,
// TH-overview-beauty, TH-overview-fallback): `metal` replaces the brass in the
// ring, crown and lettering, and `centre` the forest in the dome. A tinted seal,
// or one asked for with `uniqueIds`, gets its own gradient names, so two seals
// on one page never share colours, and a seal never borrows its gradients from
// another seal that is hidden (a browser draws nothing from a hidden one).
import { useId, type SVGProps } from "react";

export const SEAL_METAL = "#B8954F";
export const SEAL_CENTRE = "#1F4D3A";

export interface KgosiSealProps extends SVGProps<SVGSVGElement> {
  metal?: string;
  centre?: string;
  uniqueIds?: boolean;
}

export function KgosiSeal({ metal = SEAL_METAL, centre = SEAL_CENTRE, uniqueIds = false, ...props }: KgosiSealProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const own = uniqueIds || metal !== SEAL_METAL || centre !== SEAL_CENTRE;
  const id = (name: string) => (own ? `kg-${name}-${uid}` : `kg-${name}`);
  return (
    <svg viewBox="0 0 200 224" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Kgosi" {...props}>
      <defs>
        <linearGradient id={id("rg")} x1="0.15" y1="0" x2="0.85" y2="1"><stop offset="0" stopColor="#EDE4D3" /><stop offset="0.22" stopColor="#C6AA72" /><stop offset="0.45" stopColor="#786133" /><stop offset="0.62" stopColor="#D8C59E" /><stop offset="0.8" stopColor={metal} /><stop offset="1" stopColor="#534324" /></linearGradient>
        <linearGradient id={id("rgi")} x1="0.85" y1="1" x2="0.15" y2="0"><stop offset="0" stopColor="#E3D5B9" /><stop offset="0.5" stopColor="#6E592F" /><stop offset="1" stopColor="#4A3C20" /></linearGradient>
        <radialGradient id={id("dg")} cx="0.42" cy="0.32" r="0.75"><stop offset="0" stopColor="#476D5D" /><stop offset="0.6" stopColor={centre} /><stop offset="1" stopColor="#112A20" /></radialGradient>
        <radialGradient id={id("gl")} cx="0.4" cy="0.18" r="0.5"><stop offset="0" stopColor="#fff" stopOpacity="0.35" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
        <linearGradient id={id("tg")} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#EADFCA" /><stop offset="0.5" stopColor={metal} /><stop offset="1" stopColor="#816837" /></linearGradient>
        <linearGradient id={id("cb")} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#E3D5B9" /><stop offset="0.5" stopColor={metal} /><stop offset="1" stopColor="#5C4A28" /></linearGradient>
        <radialGradient id={id("jw")} cx="0.35" cy="0.3" r="0.7"><stop offset="0" stopColor="#fff" /><stop offset="0.35" stopColor="#D4BF95" /><stop offset="1" stopColor="#5C4A28" /></radialGradient>
        <filter id={id("ds")} x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="7" stdDeviation="6" floodColor="#000" floodOpacity="0.38" /></filter>
        <filter id={id("en")} x="-5%" y="-20%" width="110%" height="150%"><feDropShadow dx="0" dy="-1" stdDeviation="0.3" floodColor="#000" floodOpacity="0.7" /><feDropShadow dx="0" dy="1.2" stdDeviation="0.3" floodColor="#fff" floodOpacity="0.35" /></filter>
      </defs>
      <g filter={`url(#${id("ds")})`}>
        <circle cx="100" cy="136" r="80" fill={`url(#${id("rg")})`} />
        <circle cx="100" cy="136" r="79" fill="none" stroke="#F4EFE5" strokeOpacity="0.7" strokeWidth="1" />
        <circle cx="100" cy="136" r="66" fill={`url(#${id("rgi")})`} />
        <circle cx="100" cy="136" r="63" fill={`url(#${id("dg")})`} />
        <circle cx="100" cy="136" r="63" fill={`url(#${id("gl")})`} />
        <circle cx="100" cy="136" r="56" fill="none" stroke="#CDB584" strokeOpacity="0.45" strokeWidth="0.8" />
        <text x="101" y="147" textAnchor="middle" fontFamily="Instrument Serif, serif" fontSize="31" letterSpacing="4.5" fill={`url(#${id("tg")})`} filter={`url(#${id("en")})`}>KGOSI</text>
        <text x="100" y="172" textAnchor="middle" fontFamily="JetBrains Mono, monospace" fontSize="6.5" letterSpacing="2.5" fill="#D1BA8D" fillOpacity="0.8">EST · 2026</text>
        <g>
          <rect x="58" y="52" width="84" height="16" rx="1" fill={`url(#${id("cb")})`} />
          <line x1="58" y1="52.6" x2="142" y2="52.6" stroke="#F8F4ED" strokeWidth="1" />
          <line x1="58" y1="67.4" x2="142" y2="67.4" stroke="#4A3C20" strokeWidth="1" />
          <polygon points="58,52 66,22 72,52" fill="#D8C59E" /><polygon points="66,22 72,52 78,52" fill="#786133" />
          <polygon points="122,52 134,22 136,52" fill="#D8C59E" /><polygon points="134,22 136,52 142,52" fill="#786133" />
          <polygon points="80,52 100,6 100,52" fill="#E3D5B9" /><polygon points="100,6 100,52 120,52" fill="#816837" />
          <polygon points="72,52 78,52 80,52 86,40" fill={metal} /><polygon points="114,40 120,52 122,52" fill={metal} />
          <circle cx="66" cy="20" r="4" fill={`url(#${id("jw")})`} /><circle cx="134" cy="20" r="4" fill={`url(#${id("jw")})`} /><circle cx="100" cy="5" r="5" fill={`url(#${id("jw")})`} />
          <circle cx="80" cy="60" r="2.2" fill={`url(#${id("jw")})`} /><circle cx="100" cy="60" r="2.6" fill={`url(#${id("jw")})`} /><circle cx="120" cy="60" r="2.2" fill={`url(#${id("jw")})`} />
        </g>
      </g>
    </svg>
  );
}

export default KgosiSeal;
