import type { ComponentType } from "react";
import { createBrowserRouter, type RouteObject } from "react-router";
import { Loading } from "@/shared/ui/Loading";
import { NotFound, RouteError } from "./errors";
import { PublicLayout } from "./PublicLayout";
import { withLang } from "./withLang";
import { ExamLayout, LessonLayout, WorkLayout } from "./WorkLayout";

const page = (path: string, load: () => Promise<ComponentType>): RouteObject => ({
  path,
  lazy: async () => ({ Component: withLang(await load()) }),
});

const publicPages = [
  page("/", () => import("@/features/catalog/HomePage").then((m) => m.HomePage)),
  page("/khoa-hoc", () => import("@/features/catalog/CatalogPage").then((m) => m.CatalogPage)),
  page("/khoa-hoc/:slug", () => import("@/features/catalog/CoursePage").then((m) => m.CoursePage)),
  page("/khoa-hoc/:slug/dang-ky", () => import("@/features/catalog/RegisterPage").then((m) => m.RegisterPage)),
  page("/lich-khai-giang", () => import("@/features/catalog/SchedulePage").then((m) => m.SchedulePage)),
  page("/doanh-nghiep", () => import("@/features/catalog/Business").then((m) => m.BusinessPage)),
  page("/tra-chung-chi", () => import("@/features/catalog/Verify").then((m) => m.LookupPage)),
  page("/dang-nhap", () => import("@/features/auth/LoginPage").then((m) => m.LoginPage)),
  page("/quen-mat-khau", () => import("@/features/auth/ForgotPage").then((m) => m.ForgotPage)),
  page("/loi-moi", () => import("@/features/auth/InvitePage").then((m) => m.InvitePage)),
  page("/dat-mat-khau", () => import("@/features/auth/ResetPage").then((m) => m.ResetPage)),
  page("/chung-chi/:code", () => import("@/features/certificates/VerifyPage").then((m) => m.VerifyPage)),
  { path: "*", Component: NotFound },
];

const workPages = [
  page("/lop", () => import("@/features/classes/ClassListPage").then((m) => m.ClassListPage)),
  page("/lop/moi", () => import("@/features/classes/NewClassPage").then((m) => m.NewClassPage)),
  page("/lop/:id", () => import("@/features/classes/ClassPage").then((m) => m.ClassPage)),
  page("/lop/:id/bai-nop/:submissionId", () => import("@/features/classes/GradePage").then((m) => m.GradePage)),
  page("/hoc/:enrollmentId/bai-nop/:assignmentId", () => import("@/features/assignments/AssignmentPage").then((m) => m.AssignmentPage)),
  page("/nhan-xet", () => import("@/features/assignments/PeerListPage").then((m) => m.PeerListPage)),
  page("/nhan-xet/:submissionId", () => import("@/features/assignments/PeerPage").then((m) => m.PeerPage)),
  page("/yeu-cau", () => import("@/features/requests/MyRequestsPage").then((m) => m.MyRequestsPage)),
  page("/xu-ly-yeu-cau", () => import("@/features/requests/RequestQueuePage").then((m) => m.RequestQueuePage)),
  page("/xu-ly-yeu-cau/:requestId", () => import("@/features/requests/RequestPage").then((m) => m.RequestPage)),
  page("/quan-ly-lo-trinh", () => import("@/features/paths/PathListPage").then((m) => m.PathListPage)),
  page("/quan-ly-lo-trinh/moi", () => import("@/features/paths/PathPage").then((m) => m.NewPathPage)),
  page("/quan-ly-lo-trinh/:id", () => import("@/features/paths/PathPage").then((m) => m.PathPage)),
  page("/hoc", () => import("@/features/learning/MyClassesPage").then((m) => m.MyClassesPage)),
  page("/hoc/:enrollmentId", () => import("@/features/learning/EnrollmentPage").then((m) => m.EnrollmentPage)),
  page("/hoc/:enrollmentId/thi/:examId", () => import("@/features/exam/IntroPage").then((m) => m.IntroPage)),
  page("/lo-trinh", () => import("@/features/learning/PathsPage").then((m) => m.PathsPage)),
  page("/ghi-chu", () => import("@/features/learning/NotesPage").then((m) => m.NotesPage)),
  page("/ho-so", () => import("@/features/learning/TranscriptPage").then((m) => m.TranscriptPage)),
  page("/chung-chi", () => import("@/features/certificates/CertificateListPage").then((m) => m.CertificateListPage)),
  page("/don", () => import("@/features/orders/OrdersPage").then((m) => m.OrdersPage)),
  page("/don/moi", () => import("@/features/orders/NewOrderPage").then((m) => m.NewOrderPage)),
  page("/don/:id", () => import("@/features/orders/OrderPage").then((m) => m.OrderPage)),
  page("/don/:id/giao-cho", () => import("@/features/orders/AssignPage").then((m) => m.AssignPage)),
  page("/doanh-nghiep-khach", () => import("@/features/organizations/OrganizationsPage").then((m) => m.OrganizationsPage)),
  page("/doanh-nghiep-khach/:id", () => import("@/features/organizations/OrganizationPage").then((m) => m.OrganizationPage)),
  page("/tai-khoan", () => import("@/features/account/AccountPage").then((m) => m.AccountPage)),
  page("/dang-ky-hoc", () => import("@/features/registrations/RegistrationsPage").then((m) => m.RegistrationsPage)),
  page("/danh-muc", () => import("@/features/courses/CoursesPage").then((m) => m.CoursesPage)),
  page("/danh-muc/:id", () => import("@/features/courses/ListingPage").then((m) => m.ListingPage)),
  page("/khoa/:courseId", () => import("@/features/authoring/WorkspacePage").then((m) => m.WorkspacePage)),
  page("/khoa/:courseId/ban/:versionId", () => import("@/features/authoring/EditorPage").then((m) => m.EditorPage)),
  page("/khoa/:courseId/cau-hoi", () => import("@/features/authoring/QuestionBankPage").then((m) => m.QuestionBankPage)),
  page("/duyet", () => import("@/features/authoring/ReviewQueuePage").then((m) => m.ReviewQueuePage)),
  page("/quan-tri", () => import("@/features/admin/UsersPage").then((m) => m.UsersPage)),
  page("/quan-tri/tong-quan", () => import("@/features/admin/OverviewPage").then((m) => m.OverviewPage)),
  page("/quan-tri/chung-chi", () => import("@/features/admin/CertificatesPage").then((m) => m.CertificatesPage)),
  page("/quan-tri/viec-loi", () => import("@/features/admin/JobsPage").then((m) => m.JobsPage)),
  page("/quan-tri/nhat-ky", () => import("@/features/admin/AuditPage").then((m) => m.AuditPage)),
];

export const router = createBrowserRouter([
  {
    errorElement: <RouteError />,
    HydrateFallback: Loading,
    children: [
      { Component: PublicLayout, children: publicPages },
      { Component: WorkLayout, children: workPages },
      { Component: LessonLayout, children: [page("/hoc/:enrollmentId/bai/:lessonId", () => import("@/features/learning/LessonPage").then((m) => m.LessonPage))] },
      { Component: ExamLayout, children: [page("/thi/:attemptId", () => import("@/features/exam/ExamPage").then((m) => m.ExamPage))] },
    ],
  },
]);
