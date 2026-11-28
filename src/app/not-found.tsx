import Link from "next/link";

export default function NotFound() {
  return (
    <section className="pb-28 pt-40">
      <div className="wrap text-center">
        <p className="kick">404 · No record here</p>
        <h1 className="disp h-lg mx-auto mt-6 max-w-[760px]">This page is not in the evidence file.</h1>
        <Link href="/" className="pbtn mt-10">
          Back home
        </Link>
      </div>
    </section>
  );
}
