import Academy from "../../ui";

export default async function CourseClassroomPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Academy
      initialReady={false}
      initialView="catalog"
      initialCourseId={decodeURIComponent(id || "")}
    />
  );
}
