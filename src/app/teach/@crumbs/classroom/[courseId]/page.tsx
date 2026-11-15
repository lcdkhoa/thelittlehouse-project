import ClassroomCrumbs from "./ClassroomCrumbs";

export default async function ClassroomCrumbsIndexPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  return <ClassroomCrumbs courseId={courseId} />;
}
