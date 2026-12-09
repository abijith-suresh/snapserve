import {
  CheckCircle,
  Hammer,
  Leaf,
  Menu,
  Paintbrush,
  Sparkles,
  Star,
  Truck,
  Wind,
  Wrench,
  X,
  Zap,
} from 'lucide-react'
import type { ComponentType } from 'react'
import { useState } from 'react'
import { Link, Navigate } from 'react-router'
import { useAuthStore } from '@/features/auth/store'

interface ServiceCategory {
  label: string
  icon: ComponentType<{ className?: string }>
  iconBg: string
}
interface Stat {
  value: string
  label: string
}
interface Step {
  number: string
  title: string
  description: string
}
interface Specialist {
  name: string
  title: string
  rating: number
  reviews: number
  initials: string
}
interface Testimonial {
  quote: string
  author: string
  role: string
}

const services: ServiceCategory[] = [
  { label: 'Plumbing', icon: Wrench, iconBg: 'bg-blue-50 text-blue-500' },
  { label: 'Electrical', icon: Zap, iconBg: 'bg-yellow-50 text-yellow-500' },
  { label: 'Carpentry', icon: Hammer, iconBg: 'bg-orange-50 text-orange-500' },
  { label: 'Cleaning', icon: Sparkles, iconBg: 'bg-purple-50 text-purple-500' },
  { label: 'Painting', icon: Paintbrush, iconBg: 'bg-pink-50 text-pink-500' },
  { label: 'HVAC', icon: Wind, iconBg: 'bg-cyan-50 text-cyan-500' },
  { label: 'Landscaping', icon: Leaf, iconBg: 'bg-green-50 text-green-500' },
  { label: 'Moving', icon: Truck, iconBg: 'bg-red-50 text-red-500' },
]

const stats: Stat[] = [
  { value: '12,000+', label: 'Bookings Completed' },
  { value: '850+', label: 'Verified Specialists' },
  { value: '4.8/5', label: 'Average Rating' },
  { value: '50+', label: 'Cities Served' },
]

const steps: Step[] = [
  {
    number: '01',
    title: 'Search',
    description: 'Find the right specialist for your home service needs in seconds.',
  },
  {
    number: '02',
    title: 'Book',
    description: 'Schedule an appointment at a time that works perfectly for you.',
  },
  {
    number: '03',
    title: 'Done',
    description: 'Get the job done right by a vetted, trusted professional.',
  },
]

const specialists: Specialist[] = [
  { name: 'Alex Johnson', title: 'Master Electrician', rating: 4.9, reviews: 128, initials: 'AJ' },
  { name: 'Sarah Chen', title: 'Expert Plumber', rating: 4.8, reviews: 95, initials: 'SC' },
  { name: 'Marcus Williams', title: 'Carpenter', rating: 4.7, reviews: 72, initials: 'MW' },
]

const testimonials: Testimonial[] = [
  {
    quote:
      'SnapServe made it so easy to find a reliable plumber. The booking process was completely seamless.',
    author: 'Emily T.',
    role: 'Homeowner',
  },
  {
    quote:
      'As a business owner, I rely on SnapServe for all our facility maintenance. Outstanding service every time.',
    author: 'James R.',
    role: 'Business Owner',
  },
  {
    quote:
      'I was amazed by how quickly a specialist arrived. Highly recommend SnapServe to everyone.',
    author: 'Priya K.',
    role: 'Homeowner',
  },
]

function Navbar() {
  const [open, setOpen] = useState<boolean>(false)
  return (
    <nav
      className="sticky top-0 z-50 border-slate-100 border-b bg-white/80 backdrop-blur-md"
      style={{ fontFamily: "'Manrope', sans-serif" }}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
        <Link to="/" className="font-extrabold text-slate-900 text-xl">
          Snap<span className="text-emerald-600">Serve</span>
        </Link>
        <div className="hidden items-center gap-8 md:flex">
          <Link
            to="/specialists"
            className="font-medium text-slate-500 text-sm transition-colors hover:text-slate-900"
          >
            Browse Services
          </Link>
          <Link
            to="/login"
            className="font-medium text-slate-500 text-sm transition-colors hover:text-slate-900"
          >
            Login
          </Link>
          <Link
            to="/signup"
            className="rounded-full bg-emerald-600 px-5 py-2 font-semibold text-sm text-white transition-colors hover:bg-emerald-700"
          >
            Get Started
          </Link>
        </div>
        <button className="md:hidden" onClick={() => setOpen(!open)} aria-label="Toggle menu">
          {open ? (
            <X className="h-5 w-5 text-slate-900" />
          ) : (
            <Menu className="h-5 w-5 text-slate-900" />
          )}
        </button>
      </div>
      {open && (
        <div className="flex flex-col gap-4 border-slate-100 border-t bg-white px-6 py-4 md:hidden">
          <Link to="/specialists" className="font-medium text-slate-500 text-sm">
            Browse Services
          </Link>
          <Link to="/login" className="font-medium text-slate-500 text-sm">
            Login
          </Link>
          <Link to="/signup" className="font-semibold text-emerald-600 text-sm">
            Get Started
          </Link>
        </div>
      )}
    </nav>
  )
}

function HeroSection() {
  return (
    <section className="flex min-h-[85vh] items-center py-16 md:py-24">
      <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-16 px-6 lg:grid-cols-2">
        <div>
          <span className="mb-6 inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-600 text-xs">
            <CheckCircle className="h-3.5 w-3.5" />
            Trusted by 12,000+ homeowners
          </span>
          <h1
            className="font-extrabold text-4xl text-slate-900 leading-tight md:text-5xl"
            style={{ fontFamily: "'Manrope', sans-serif" }}
          >
            Home services you can actually trust.
          </h1>
          <p
            className="mt-4 max-w-md text-lg text-slate-500"
            style={{ fontFamily: "'Manrope', sans-serif" }}
          >
            Connect with verified professionals for every home need. Book instantly, pay
            transparently.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/signup"
              className="rounded-full bg-emerald-600 px-8 py-3 font-semibold text-sm text-white transition-colors hover:bg-emerald-700"
            >
              Get Started
            </Link>
            <Link
              to="/specialists"
              className="rounded-full border border-slate-200 px-8 py-3 font-medium text-slate-700 text-sm transition-colors hover:bg-slate-50"
            >
              Browse Services
            </Link>
          </div>
          <div className="mt-8 flex items-center gap-6">
            {['Verified Pros', 'Instant Booking', 'Satisfaction Guaranteed'].map((item) => (
              <span key={item} className="flex items-center gap-1.5 text-slate-500 text-sm">
                <CheckCircle className="h-4 w-4 text-emerald-600" />
                {item}
              </span>
            ))}
          </div>
        </div>
        <div className="rounded-3xl bg-gradient-to-br from-emerald-50 to-teal-50 p-6">
          <div className="grid grid-cols-3 gap-3">
            {services.slice(0, 6).map((s) => (
              <div
                key={s.label}
                className="flex flex-col items-center gap-2 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm"
              >
                <div
                  className={`h-10 w-10 rounded-xl ${s.iconBg} flex items-center justify-center`}
                >
                  <s.icon className="h-5 w-5" />
                </div>
                <span className="font-medium text-slate-700 text-xs">{s.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

function ServicesSection() {
  return (
    <section className="bg-slate-50 py-20">
      <div className="mx-auto max-w-7xl px-6">
        <h2
          className="font-bold text-2xl text-slate-900"
          style={{ fontFamily: "'Manrope', sans-serif" }}
        >
          Our Services
        </h2>
        <p className="mt-1 mb-8 text-slate-500">Find an expert for every home need.</p>
        <div className="flex gap-4 overflow-x-auto pb-4 [&::-webkit-scrollbar]:hidden">
          {services.map((s) => (
            <div
              key={s.label}
              className="flex min-w-[180px] shrink-0 cursor-pointer flex-col items-center gap-3 rounded-2xl border border-slate-100 bg-white p-6 shadow-sm transition-all hover:border-emerald-200 hover:shadow-md"
            >
              <div className={`rounded-xl p-3 ${s.iconBg}`}>
                <s.icon className="h-6 w-6" />
              </div>
              <span className="font-medium text-slate-700 text-sm">{s.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function WhySection() {
  const reasons = [
    {
      title: 'Verified Professionals',
      desc: 'Every specialist goes through background checks and skill verification before joining our platform.',
    },
    {
      title: 'Instant Booking',
      desc: 'Book a specialist in seconds with real-time availability. No back-and-forth calls needed.',
    },
    {
      title: 'Satisfaction Guaranteed',
      desc: "If you're not happy with the service, we'll make it right. Your satisfaction is our priority.",
    },
  ]
  return (
    <section className="py-20">
      <div className="mx-auto max-w-7xl px-6">
        <h2
          className="mb-12 text-center font-bold text-2xl text-slate-900"
          style={{ fontFamily: "'Manrope', sans-serif" }}
        >
          Why SnapServe
        </h2>
        <div className="grid grid-cols-1 gap-10 md:grid-cols-3">
          {reasons.map((r) => (
            <div key={r.title}>
              <CheckCircle className="mb-4 h-8 w-8 text-emerald-600" />
              <h3
                className="font-bold text-lg text-slate-900"
                style={{ fontFamily: "'Manrope', sans-serif" }}
              >
                {r.title}
              </h3>
              <p className="mt-2 text-slate-500 text-sm leading-relaxed">{r.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function StatsSection() {
  return (
    <section className="border-slate-100 border-y py-16">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-8 px-6 md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="text-center">
            <p
              className="font-extrabold text-4xl text-emerald-600"
              style={{ fontFamily: "'Manrope', sans-serif" }}
            >
              {s.value}
            </p>
            <p className="mt-1 text-slate-500 text-sm">{s.label}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

function HowItWorksSection() {
  return (
    <section className="bg-slate-50 py-20">
      <div className="mx-auto max-w-7xl px-6">
        <h2
          className="mb-16 text-center font-bold text-2xl text-slate-900"
          style={{ fontFamily: "'Manrope', sans-serif" }}
        >
          How It Works
        </h2>
        <div className="grid grid-cols-1 gap-12 md:grid-cols-3">
          {steps.map((step) => (
            <div key={step.number} className="relative text-center">
              <span
                className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 select-none font-extrabold text-[6rem] text-emerald-50 leading-none"
                style={{ fontFamily: "'Manrope', sans-serif" }}
              >
                {step.number}
              </span>
              <div className="relative pt-16">
                <h3
                  className="font-bold text-slate-900 text-xl"
                  style={{ fontFamily: "'Manrope', sans-serif" }}
                >
                  {step.title}
                </h3>
                <p className="mt-2 text-slate-500 text-sm leading-relaxed">{step.description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function SpecialistsSection() {
  return (
    <section className="py-20">
      <div className="mx-auto max-w-7xl px-6">
        <h2
          className="mb-12 text-center font-bold text-2xl text-slate-900"
          style={{ fontFamily: "'Manrope', sans-serif" }}
        >
          Top Specialists
        </h2>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {specialists.map((sp) => (
            <div
              key={sp.name}
              className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm"
            >
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-teal-500 font-bold text-lg text-white">
                {sp.initials}
              </div>
              <h3 className="font-bold text-slate-900">{sp.name}</h3>
              <p className="text-slate-500 text-sm">{sp.title}</p>
              <div className="mt-3 flex items-center gap-0.5">
                {[1, 2, 3, 4, 5].map((i) => (
                  <Star key={i} className="h-4 w-4 fill-yellow-400 text-yellow-400" />
                ))}
                <span className="ml-1.5 text-slate-500 text-sm">
                  {sp.rating} ({sp.reviews})
                </span>
              </div>
              <Link
                to="/signup"
                className="mt-4 block w-full rounded-xl border border-emerald-600 py-2 text-center font-semibold text-emerald-600 text-sm transition-colors hover:bg-emerald-50"
              >
                Book Now
              </Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function TestimonialsSection() {
  return (
    <section className="bg-slate-50 py-20">
      <div className="mx-auto max-w-7xl px-6">
        <h2
          className="mb-12 text-center font-bold text-2xl text-slate-900"
          style={{ fontFamily: "'Manrope', sans-serif" }}
        >
          What Our Customers Say
        </h2>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {testimonials.map((t) => (
            <div
              key={t.author}
              className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm"
            >
              <div className="mb-4 flex items-center gap-0.5">
                {[1, 2, 3, 4, 5].map((i) => (
                  <Star key={i} className="h-4 w-4 fill-yellow-400 text-yellow-400" />
                ))}
              </div>
              <p className="mb-4 text-slate-600 text-sm italic leading-relaxed">"{t.quote}"</p>
              <p className="font-semibold text-slate-900 text-sm">{t.author}</p>
              <p className="text-slate-400 text-xs">{t.role}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function HomeFooter() {
  return (
    <footer className="bg-slate-900 py-12" style={{ fontFamily: "'Manrope', sans-serif" }}>
      <div className="mx-auto max-w-7xl px-6">
        <div className="flex flex-col items-center justify-between gap-6 md:flex-row">
          <Link to="/" className="font-extrabold text-white text-xl">
            SnapServe
          </Link>
          <div className="flex items-center gap-8">
            <Link
              to="/specialists"
              className="text-slate-300 text-sm transition-colors hover:text-white"
            >
              Browse Services
            </Link>
            <Link to="/login" className="text-slate-300 text-sm transition-colors hover:text-white">
              Login
            </Link>
            <Link
              to="/signup"
              className="text-slate-300 text-sm transition-colors hover:text-white"
            >
              Sign Up
            </Link>
          </div>
        </div>
        <div className="mt-8 border-slate-800 border-t pt-8">
          <p className="text-center text-slate-500 text-xs">
            &copy; 2024 SnapServe. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  )
}

export default function HomePage() {
  const { isAuthenticated, user } = useAuthStore()

  if (isAuthenticated && user) {
    return <Navigate to={`/${user.role}/dashboard`} replace />
  }

  return (
    <div className="min-h-screen bg-white" style={{ fontFamily: "'Manrope', sans-serif" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap');`}</style>
      <Navbar />
      <HeroSection />
      <ServicesSection />
      <WhySection />
      <StatsSection />
      <HowItWorksSection />
      <SpecialistsSection />
      <TestimonialsSection />
      <HomeFooter />
    </div>
  )
}
