/** Design-system gallery: one Studio composition per component / motion, over sample footage. */
import { AbsoluteFill, Img, Sequence, staticFile } from "remotion";
import { t } from "../../brand/i18n";
import { brand } from "../../brand/tokens";
import {
  BrandBackground,
  Callout,
  Captions,
  EndCard,
  Hook,
  LowerThird,
  PhoneFrame,
  QuoteCard,
  SafeZoneGuide,
  Sticker,
  TitleCard,
} from "../ds";
import { Flash, MotionLayer, type MotionKind } from "../ds/Motion";
import { toPages } from "../lab/timeline";

export const GALLERY_ITEMS = [
  "Hook",
  "LowerThird",
  "Captions",
  "Callout",
  "Sticker",
  "TitleCard",
  "QuoteCard",
  "PhoneFrame",
  "EndCard",
  "Motion-push",
  "Motion-pull",
  "Motion-punch",
  "Motion-snap",
  "Motion-whip",
  "Motion-shake",
] as const;
type Item = (typeof GALLERY_ITEMS)[number];

const Sample: React.FC = () => (
  <Img src={staticFile("samples/talking-head.jpg")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
);

const words = t("Your whole business, one click away.").split(" ").map((w, i) => ({
  text: (i ? " " : "") + w,
  startMs: i * 380,
  endMs: i * 380 + 340,
}));

const content = (item: Item) => {
  if (item.startsWith("Motion-")) {
    const kind = item.slice(7) as MotionKind;
    return (
      <>
        <MotionLayer framing={{ kind, scale: kind === "punch" ? 1.14 : 1, x: 0.5, y: 0.35 }}>
          <Sample />
        </MotionLayer>
        {kind === "punch" ? <Flash /> : null}
      </>
    );
  }
  switch (item) {
    case "Hook":
      return <><Sample /><Hook eyebrow={t("Small business tip")} text={t("Stop losing hours in Excel")} /></>;
    case "LowerThird":
      return <><Sample /><LowerThird name={t("Anna")} role={t("business owner")} /></>;
    case "Captions":
      return <><Sample /><Captions pages={toPages(words)} /></>;
    case "Callout":
      return <><Sample /><Callout text={t("Online payments")} x={0.32} y={0.42} side="right" /></>;
    case "Sticker":
      return <><Sample /><Sticker src="🏆" x={0.75} y={0.3} size={240} /></>;
    case "TitleCard":
      return <><Sample /><TitleCard eyebrow={t("Step 2")} title={t("Online payments, no chasing")} /></>;
    case "QuoteCard":
      return <><Sample /><QuoteCard quote={t("{brand} saves me up to 80% of my admin time", { brand: brand.name })} author={t("Anna")} school={t("Design studio")} /></>;
    case "PhoneFrame":
      return (
        <BrandBackground>
          <AbsoluteFill style={{ alignItems: "center", justifyContent: "flex-start", paddingTop: 180 }}>
            <PhoneFrame>
              <Img src={staticFile("samples/laptop-demo.jpg")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            </PhoneFrame>
          </AbsoluteFill>
        </BrandBackground>
      );
    case "EndCard":
      return <EndCard />;
  }
};

export const Gallery: React.FC<{ item: Item; showSafe?: boolean }> = ({ item, showSafe }) => (
  <AbsoluteFill style={{ backgroundColor: "black" }}>
    <Sequence>{content(item)}</Sequence>
    {showSafe ? <SafeZoneGuide /> : null}
  </AbsoluteFill>
);
