import { describe, expect, it } from "vitest";
import { yetiPhotoFields } from "./rpcProxy";

const MINTED_PHOTO =
  "0000371916beb51c9fa41bed4818b5e902ba247012c94795c3e4ceb568ab874fc2fd08676f5f7965746973095965746950686f746f00010400000000000000ad010616667eb95405a6c208dacd30cf8e57922d2c2c8f83ef2863c5812433a11096114d797374696320596574692023333034360453616765002b434a416f37664d636e4449314544707477595a674b53324c35376b38494848456f53693232354b68756977e60b0000000000004a63e4557df9f615a041a0d8a645f1157a367338a27d1924ed6d93e4ce365857208de75e6d31f56582ff7bcf56224f9a0a37fa8babe263b84d1b61ab608456ef49";

describe("yetiPhotoFields", () => {
  it("reads the picture id from a minted Yeti photo", () => {
    const fields = yetiPhotoFields(Uint8Array.from(Buffer.from(MINTED_PHOTO, "hex")));
    expect(fields).toMatchObject({
      name: "Mystic Yeti #3046",
      rarity: "Sage",
      walrus_blob_id: "CJAo7fMcnDI1EDptwYZgKS2L57k8IHHEoSi225Khuiw",
      mystic_number: "3046",
    });
  });
});
