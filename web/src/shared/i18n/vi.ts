import { admin } from "./vi/admin";
import { auth } from "./vi/auth";
import { authoring } from "./vi/authoring";
import { review } from "./vi/review";
import { study } from "./vi/study";
import { lesson } from "./vi/lesson";
import { catalog } from "./vi/catalog";
import { certificates } from "./vi/certificates";
import { classes } from "./vi/classes";
import { common } from "./vi/common";
import { evidence } from "./vi/evidence";
import { exam } from "./vi/exam";
import { home } from "./vi/home";
import { learning } from "./vi/learning";
import { list } from "./vi/list";
import { orders } from "./vi/orders";
import { staff } from "./vi/staff";

export const vi = { ...common, ...home, ...catalog, ...auth, ...admin, ...evidence, ...classes, ...learning, ...exam, ...certificates, ...list, ...staff, ...orders, ...authoring, ...review, ...study, ...lesson } as const;
