import { NextResponse } from "next/server";
import { NFTStorage } from "nft.storage";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!process.env.NFT_STORAGE_TOKEN) {
    return NextResponse.json(
      { error: "NFT.storage API token is missing on the server." },
      { status: 500 },
    );
  }

  const form = await request.formData();
  const file = form.get("file");
  const name = form.get("name")?.toString() ?? "certificate.pdf";

  if (!file || !(file instanceof File)) {
    return NextResponse.json(
      { error: "No certificate file found in the request." },
      { status: 400 },
    );
  }

  const client = new NFTStorage({ token: process.env.NFT_STORAGE_TOKEN });

  const cid = await client.storeBlob(file);
  const url = `https://ipfs.io/ipfs/${cid}?filename=${encodeURIComponent(name)}`;

  return NextResponse.json({ cid, url });
}

