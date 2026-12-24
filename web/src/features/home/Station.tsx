import type { ComponentType } from "react";
import { getLang, t } from "@/shared/i18n";
import { EVIDENCE } from "./evidence.sample";
import type { FIELDS } from "./sample";

type Props = {
  field: (typeof FIELDS)[number];
  Art: ComponentType;
  picked: number | undefined;
  onPick: (choice: number) => void;
  onCourses: () => void;
};

/** Một trạm: câu hỏi, ba thứ gặp ở đó, và lý do vì sao thứ đã chọn là hay chưa phải bằng chứng. */
export function Station({ field, Art, picked, onPick, onCourses }: Props) {
  const lang = getLang();
  const choices = EVIDENCE[field.id];
  const choice = picked === undefined ? undefined : choices[picked];
  const solved = choice?.proof === true;
  return (
    <article className="panel st" id={field.id}>
      <div className="say">
        <h3>{field.name[lang]}</h3>
        <p className="q" id={`${field.id}-q`}>
          {field.question[lang]}
        </p>
        <div className="picks" role="group" aria-labelledby={`${field.id}-q`}>
          {choices.map((c, i) =>
            solved && i !== picked ? null : (
              <button
                key={c.label.vi}
                type="button"
                aria-pressed={i === picked}
                className={i === picked ? (solved ? "pick yes" : "pick no") : "pick"}
                onClick={(event) => {
                  onPick(i);
                  // Máy ở trạm chạy lại, như khi trỏ chuột vào cảnh.
                  if (c.proof) event.currentTarget.closest(".st")?.dispatchEvent(new Event("mouseenter"));
                }}
              >
                {c.label[lang]}
              </button>
            ),
          )}
        </div>
        <div className="verdict" role="status">
          {choice && (
            <p>
              <b>{t(solved ? "home.pick.yes" : "home.pick.no")}</b> {choice.why[lang]}
            </p>
          )}
        </div>
        {solved && (
          <a className="learn" href="#lich" onClick={onCourses}>
            {t("home.pick.learn", { field: field.name[lang] })}
          </a>
        )}
      </div>
      <Art />
    </article>
  );
}
