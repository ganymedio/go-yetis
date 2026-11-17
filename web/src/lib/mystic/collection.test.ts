import { describe, expect, it } from "vitest";
import { mysticNumberFor, mysticObjectId, parseMysticObject } from "./collection";

describe("mystic yetis", () => {
  it("picks the same number for the same place and hour", () => {
    expect(mysticNumberFor(40.7812, -73.9665, 10, 0)).toBe(mysticNumberFor(40.7812, -73.9665, 10, 0));
    const number = mysticNumberFor(40.7812, -73.9665, 10, 0);
    expect(number).toBeGreaterThanOrEqual(1);
    expect(number).toBeLessThanOrEqual(5555);
  });

  it("points number 758 at the mainnet object", () => {
    expect(mysticObjectId(758)).toBe("0x000987c275245c8727e1b6c730ab33d76f8b630bbbae15000f87b58ca793569d");
  });

  it("reads the tier, character, and image from a Mystic Yeti object", () => {
    const yeti = parseMysticObject(758, mysticObjectId(758), {
      name: "Mystic Yeti #758",
      image_url: "https://walrus.tusky.io/example",
      attributes: {
        map: {
          contents: [
            { key: "Rarity Tier", value: "Tier 4" },
            { key: "Mystic  Yeti", value: "Bubble Yeti" },
          ],
        },
      },
    });
    expect(yeti.rarity).toBe("Mystic");
    expect(yeti.character).toBe("Bubble Yeti");
    expect(yeti.imageUrl).toBe("https://walrus.tusky.io/example");
  });
});
