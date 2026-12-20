import Link from 'next/link'

export default function RiderGate({ next }: { next: string }) {
  return (
    <div className="mx-auto max-w-xl px-4 pt-10 sm:px-6">
      <h1 className="h-display text-[32px] sm:text-[44px]">Find riders</h1>
      <p className="mt-4 text-[17px] text-asphalt-2">
        Save your rider profile to see people who ride what you ride. Choose a name, a username and what you ride, and confirm you’re 16 or older.
      </p>
      <Link href={`/me?next=${encodeURIComponent(next)}`} className="btn btn-curb mt-5">Set up your rider profile</Link>
    </div>
  )
}
