import CetakClient from "./CetakClient";

export default async function HalamanCetak({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CetakClient id={id} />;
}
