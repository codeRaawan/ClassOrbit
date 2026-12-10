import { NextResponse } from "next/server";
import { generateStudentExcelTemplate } from "@/lib/excel";

export async function GET() {
  const buffer = generateStudentExcelTemplate();

  return new Response(Buffer.from(buffer), {
    status: 200,
    headers: {
      "Content-Disposition": 'attachment; filename="ClassOrbit_Student_Import_Template.xlsx"',
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    },
  });
}
