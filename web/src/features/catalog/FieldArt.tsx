import type { ComponentType } from "react";
import { StationAutomotive } from "@/shared/ui/art/StationAutomotive";
import { StationEnergy } from "@/shared/ui/art/StationEnergy";
import { StationEnvironment } from "@/shared/ui/art/StationEnvironment";
import { StationFood } from "@/shared/ui/art/StationFood";
import { StationInfosec } from "@/shared/ui/art/StationInfosec";
import { StationQuality } from "@/shared/ui/art/StationQuality";
import { StationSafety } from "@/shared/ui/art/StationSafety";
import type { CourseField, CourseLevel } from "./types";
import "./catalog.css";

const ART: Record<CourseField, ComponentType> = {
  quality: StationQuality,
  environment: StationEnvironment,
  safety: StationSafety,
  energy: StationEnergy,
  infosec: StationInfosec,
  food: StationFood,
  automotive: StationAutomotive,
};

/** Bìa khóa học: nơi làm việc của lĩnh vực. Màu trời và khung hình đổi theo cấp độ. */
export function FieldArt({ field, level, className = "" }: { field: CourseField; level: CourseLevel; className?: string }) {
  const Art = ART[field];
  return (
    <div className={`cover cover-${level} ${className}`} data-field={field}>
      <Art />
    </div>
  );
}
