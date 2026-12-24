import { admin } from "./en/admin";
import { auth } from "./en/auth";
import { authoring } from "./en/authoring";
import { review } from "./en/review";
import { lesson } from "./en/lesson";
import { catalog } from "./en/catalog";
import { certificates } from "./en/certificates";
import { classes } from "./en/classes";
import { common } from "./en/common";
import { evidence } from "./en/evidence";
import { exam } from "./en/exam";
import { home } from "./en/home";
import { learning } from "./en/learning";
import { list } from "./en/list";
import { orders } from "./en/orders";
import { staff } from "./en/staff";
import type { Messages } from "./index";

export const en: Messages = { ...common, ...home, ...catalog, ...auth, ...admin, ...evidence, ...classes, ...learning, ...exam, ...certificates, ...list, ...staff, ...orders, ...authoring, ...review, ...lesson };
