import { Composition, Folder } from "remotion";
import { formats } from "../brand/tokens";
import { Gallery, GALLERY_ITEMS } from "./gallery/Gallery";
import type { ShortProps } from "./lab/schema";
import { FPS, Short, calculateShortMetadata } from "./templates/Short";
import { demoProps } from "./gallery/demo";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      {/* The renderer used by `lab render` and the dashboard. Props come from project.json. */}
      <Composition
        id="Short"
        component={Short}
        fps={FPS}
        durationInFrames={300}
        {...formats.vertical}
        defaultProps={demoProps satisfies ShortProps}
        calculateMetadata={calculateShortMetadata}
      />
      <Folder name="DesignSystem">
        {GALLERY_ITEMS.map((item) => (
          <Composition
            key={item}
            id={`DS-${item}`}
            component={Gallery}
            fps={FPS}
            durationInFrames={90}
            {...formats.vertical}
            defaultProps={{ item, showSafe: true }}
          />
        ))}
      </Folder>
    </>
  );
};
