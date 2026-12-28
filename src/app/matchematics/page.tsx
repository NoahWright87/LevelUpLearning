import type { Metadata } from "next";
import MatchematicsApp from "@/components/matchematics/MatchematicsApp";
import { COPY } from "@/content/copy";

export const metadata: Metadata = {
  title: COPY.matchematics.metaTitle.text,
  description: COPY.matchematics.metaDescription.text,
};

export default function MatchematicsPage() {
  return <MatchematicsApp />;
}
