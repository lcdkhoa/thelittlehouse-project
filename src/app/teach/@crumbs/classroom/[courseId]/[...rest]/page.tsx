import ClassroomCrumbs from "../ClassroomCrumbs";

export default async function ClassroomCrumbsRestPage({
  params,
}: {
  params: Promise<{ courseId: string; rest: string[] }>;
}) {
  const { courseId } = await params;
  return <ClassroomCrumbs courseId={courseId} />;
}
