import { Img, staticFile } from "remotion";

export const LogoMark: React.FC<{ size: number; style?: React.CSSProperties }> = ({ size, style }) => (
  <Img src={staticFile("brand/logo-mark.png")} style={{ height: size, ...style }} />
);

export const Wordmark: React.FC<{ height: number; white?: boolean }> = ({ height, white }) => (
  <Img src={staticFile("brand/logo-wordmark.png")} style={{ height, filter: white ? "invert(1)" : undefined }} />
);

/** Mark + wordmark lockup. */
export const Logo: React.FC<{ height: number; white?: boolean }> = ({ height, white }) => (
  <div style={{ display: "flex", alignItems: "center", gap: height * 0.26 }}>
    <LogoMark size={height * 1.2} />
    <Wordmark height={height} white={white} />
  </div>
);
