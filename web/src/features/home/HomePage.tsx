import { useGSAP } from "@gsap/react";
import { useRef, useState } from "react";
import { useLang } from "@/shared/i18n";
import { Business } from "./Business";
import { playHome } from "./motion";
import type { FieldId } from "./sample";
import { Schedule } from "./Schedule";
import { Verify } from "./Verify";
import { Walk } from "./Walk";
import "./home.css";

export function HomePage() {
  const lang = useLang();
  const [field, setField] = useState<FieldId | "">("");
  const scope = useRef<HTMLDivElement>(null);
  useGSAP(() => (scope.current ? playHome(scope.current) : undefined), { scope, dependencies: [lang], revertOnUpdate: true });
  return (
    <div ref={scope} className="home">
      <Walk onCourses={setField} />
      <Schedule field={field} onField={setField} />
      <Business />
      <Verify />
    </div>
  );
}
