'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Mail, MessageCircle, Linkedin, Twitter } from 'lucide-react'
import { ContactFormModal } from './contact-form-modal'

export default function Footer() {
  const pathname = usePathname()
  const [currentYear, setCurrentYear] = useState(new Date().getFullYear())
  const [lastUpdate, setLastUpdate] = useState('')
  const [contactOpen, setContactOpen] = useState(false)

  useEffect(() => {
    setCurrentYear(new Date().getFullYear())
    setLastUpdate(new Date().toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' }))
  }, [])

  if (pathname === '/despega' || pathname?.startsWith('/despega/') || pathname === '/municipal' || pathname === '/para-municipalidades/panel') return null

  // Contact information
  const contactEmail = 'info@despegatucarrera.com'
  const contactPhone = '56963160187'
  const whatsappUrl = `https://wa.me/${contactPhone}?text=Hola%2C%20me%20gustar%C3%ADa%20conocer%20m%C3%A1s%20sobre%20Despega%20Tu%20Carrera`

  return (
    <>
      <ContactFormModal open={contactOpen} onOpenChange={setContactOpen} />
      <footer className={`w-full border-t border-muted/20 dark:border-muted/80 mt-20 py-12 ${pathname === '/para-municipalidades' ? 'print:hidden' : ''}`}>
        <div className="container mx-auto px-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8">
            {/* Brand */}
            <div>
              <h3 className="font-bold text-lg mb-4">Despega Tu Carrera</h3>
              <p className="text-sm text-foreground/60">Claridad, práctica y decisiones conectadas en cuatro etapas.</p>
            </div>

            {/* Product */}
            <div>
              <h4 className="font-semibold mb-4 text-sm">Producto</h4>
              <ul className="space-y-2 text-sm">
                <li><Link href="/instalar" className="inline-flex min-h-11 items-center underline">Instalar DTC</Link></li>
                <li><Link href="/como-funciona" className="text-foreground/60 hover:text-foreground transition">Cómo Funciona</Link></li>
                <li><Link href="/despega/a1-cerebral-intro" className="text-foreground/60 hover:text-foreground transition">A1 · Despega Cerebral</Link></li>
                <li><Link href="/despega/a2" className="text-foreground/60 hover:text-foreground transition">A2 · Tu Ruta</Link></li>
                <li><Link href="/despega/a3" className="text-foreground/60 hover:text-foreground transition">A3 · Entrenamiento</Link></li>
                <li><Link href="/despega/a4" className="text-foreground/60 hover:text-foreground transition">A4 · Radar Estratégico</Link></li>
                <li><Link href="/para-municipalidades" className="text-foreground/60 hover:text-foreground transition">Municipalidades y OMIL</Link></li>
                <li><Link href="/para-empresas" className="text-foreground/60 hover:text-foreground transition">Para Empresas</Link></li>
              </ul>
            </div>

            {/* Legal */}
            <div>
              <h4 className="font-semibold mb-4 text-sm">Legal</h4>
              <ul className="space-y-2 text-sm">
                <li><Link href="/privacy" className="text-foreground/60 hover:text-foreground transition">Privacidad</Link></li>
                <li><Link href="/terms" className="text-foreground/60 hover:text-foreground transition">Términos</Link></li>
                <li><Link href="/contact" className="text-foreground/60 hover:text-foreground transition">Contacto</Link></li>
              </ul>
            </div>

            {/* Contact & Community */}
            <div>
              <h4 className="font-semibold mb-4 text-sm">Contacto & Comunidad</h4>
              <ul className="space-y-3 text-sm">
                {/* Email - Opens Modal */}
                <li>
                  <button 
                    onClick={() => setContactOpen(true)}
                    className="text-foreground/60 hover:text-foreground transition flex items-center gap-2 cursor-pointer"
                  >
                    <Mail className="w-4 h-4" />
                    {contactEmail}
                  </button>
                </li>
                {/* WhatsApp */}
                <li>
                  <a 
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-foreground/60 hover:text-foreground transition flex items-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4" />
                    +56 9 6316 0187
                  </a>
                </li>
                {/* LinkedIn */}
                <li>
                  <a 
                    href="https://linkedin.com/company/despegatucarrera"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-foreground/60 hover:text-foreground transition flex items-center gap-2"
                  >
                    <Linkedin className="w-4 h-4" />
                    LinkedIn
                  </a>
                </li>
                {/* Twitter */}
                <li>
                  <a 
                    href="https://twitter.com/despegatucarrera"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-foreground/60 hover:text-foreground transition flex items-center gap-2"
                  >
                    <Twitter className="w-4 h-4" />
                    Twitter
                  </a>
                </li>
              </ul>
            </div>
          </div>

          {/* Divider */}
          <div className="border-t border-muted/20 dark:border-muted/80 pt-8">
            <div className="flex flex-col md:flex-row justify-between items-center text-sm text-foreground/60">
              <p>&copy; {currentYear} Despega Tu Carrera. Todos los derechos reservados.</p>
              {lastUpdate && <p>Última actualización: {lastUpdate}</p>}
            </div>
          </div>
        </div>
      </footer>
    </>
  )
}
