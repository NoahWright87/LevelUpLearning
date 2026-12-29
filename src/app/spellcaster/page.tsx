import type { Metadata } from "next";
import SpellcasterApp from "@/components/spellcaster/SpellcasterApp";
import { COPY } from "@/content/copy";

export const metadata: Metadata = {
  title: COPY.spellcaster.metaTitle.text,
  description: COPY.spellcaster.metaDescription.text,
};

export default function SpellcasterPage() {
  return <SpellcasterApp />;
}
