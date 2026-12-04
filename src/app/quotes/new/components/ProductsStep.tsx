"use client"

import { useState, useEffect, useRef } from "react"
import { useQuery } from "@tanstack/react-query"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Search, ShoppingCart, Trash2, ChevronLeft, GripVertical } from "lucide-react"
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragEndEvent } from "@dnd-kit/core"
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import api from "@/lib/api"
import { QuoteData } from "../page"
import { toast } from "sonner"

interface ProductsStepProps {
  data: QuoteData
  onUpdate: (data: Partial<QuoteData>) => void
  onNext: () => void
  onBack: () => void
}

interface Product {
  product_id: number
  product_name: string
  product_price: number // Final price with discounts
  original_price?: number // Base customer-type price (wholesale or retail) without additional discounts
  base_retail_price?: number
  base_wholesale_price?: number
  product_status: number
  categories?: Array<{
    category_id: number
    category_name: string
  }>
  options?: Array<{
    product_option_id: number
    option_id: number
    option_name: string
    option_value_id: number
    option_value_name: string
    option_price: number // Final price with discounts
    option_base_price?: number // Base customer-type price without additional discounts
    original_option_price?: number // Alias for option_base_price
    option_price_prefix: string
    option_required: number
  }>
}

interface Category {
  category_id: number
  category_name: string
  is_healthy_choice?: boolean
}

interface CartProduct {
  product_id: number
  name: string
  category: string
  price: number // Display price (final price with discounts) - shown to user
  base_price?: number // Base customer-type price (for backend calculation) - optional, falls back to price
  quantity: number
  comment?: string
  add_ons: Array<{
    name: string
    price: number // Display price
    base_price?: number // Base price for backend - optional
    quantity: number
    product_option_id?: number
    option_value_id?: number
  }>
}

// Sortable Item Component
// Typable quantity input: lets the user clear/type freely, commits (min 1) on change when valid and on blur
export function QtyInput({ value, onCommit, className = "" }: { value: number; onCommit: (v: number) => void; className?: string }) {
  const [text, setText] = useState(String(value))
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (!focused) setText(String(value))
  }, [value, focused])

  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      value={text}
      onFocus={(e) => { setFocused(true); e.target.select() }}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "")
        setText(digits)
        const n = parseInt(digits, 10)
        if (n >= 1) onCommit(n)
      }}
      onBlur={() => {
        setFocused(false)
        const n = parseInt(text, 10)
        const final = n >= 1 ? n : 1
        setText(String(final))
        onCommit(final)
      }}
      onClick={(e) => e.stopPropagation()}
      className={`text-center bg-transparent outline-none focus:ring-1 focus:ring-[#C62828] rounded ${className}`}
      style={{ fontFamily: 'Albert Sans' }}
    />
  )
}

function SortableCartItem({ item, index, onRemove, onQuantityChange, onAddOnQuantityChange, onCommentChange }: {
  item: CartProduct
  index: number
  onRemove: (index: number) => void
  onQuantityChange: (index: number, value: number) => void
  onAddOnQuantityChange: (cartIndex: number, addonIndex: number, value: number) => void
  onCommentChange: (index: number, comment: string) => void
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: `cart-item-${index}` })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  return (
    <div ref={setNodeRef} style={style} className="border-b border-gray-100 pb-4">
      <div className="flex items-start gap-2 mb-2">
        <button
          {...attributes}
          {...listeners}
          className="text-gray-400 hover:text-gray-600 cursor-grab active:cursor-grabbing mt-1"
        >
          <GripVertical className="h-5 w-5" />
        </button>
        <div className="flex-1">
          <div className="flex items-start justify-between mb-2">
            <div className="flex-1">
              <p className="text-sm font-medium text-gray-900" style={{ fontFamily: 'Albert Sans' }}>
                {item.name}
              </p>
              {item.add_ons.length > 0 && (
                <p className="text-xs text-gray-600 mt-1" style={{ fontFamily: 'Albert Sans' }}>
                  Add ons: {item.add_ons.map(a => a.name).join(", ")}
                </p>
              )}
            </div>
            <button
              onClick={() => onRemove(index)}
              className="text-[#C62828] hover:text-[#B71C1C] ml-2"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2 bg-gray-100 rounded-md">
              <button
                onClick={() => onQuantityChange(index, Math.max(1, item.quantity - 1))}
                className="px-2 py-1 text-gray-600 hover:text-gray-900"
              >
                -
              </button>
              <QtyInput value={item.quantity} onCommit={(v) => onQuantityChange(index, v)} className="w-14 text-sm font-medium" />
              <button
                onClick={() => onQuantityChange(index, item.quantity + 1)}
                className="px-2 py-1 text-gray-600 hover:text-gray-900"
              >
                +
              </button>
            </div>
            <span className="text-sm font-medium text-gray-900" style={{ fontFamily: 'Albert Sans' }}>
              ${item.price.toFixed(2)}
            </span>
          </div>

          {/* Product Comment */}
          <div className="mt-2">
            <Textarea
              placeholder="Add product comment..."
              value={item.comment || ""}
              onChange={(e) => onCommentChange(index, e.target.value)}
              rows={2}
              className="text-xs border-gray-300 resize-none"
              style={{ fontFamily: 'Albert Sans' }}
            />
          </div>

          {item.add_ons.map((addon, addonIndex) => (
            <div key={addonIndex} className="flex items-center justify-between mt-2 ml-4">
              <p className="text-xs text-gray-600" style={{ fontFamily: 'Albert Sans' }}>
                {addon.name}
              </p>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 bg-gray-100 rounded-md">
                  <button
                    onClick={() => onAddOnQuantityChange(index, addonIndex, Math.max(1, addon.quantity - 1))}
                    className="px-1.5 py-0.5 text-xs text-gray-600 hover:text-gray-900"
                  >
                    -
                  </button>
                  <QtyInput value={addon.quantity} onCommit={(v) => onAddOnQuantityChange(index, addonIndex, v)} className="w-12 text-xs font-medium" />
                  <button
                    onClick={() => onAddOnQuantityChange(index, addonIndex, addon.quantity + 1)}
                    className="px-1.5 py-0.5 text-xs text-gray-600 hover:text-gray-900"
                  >
                    +
                  </button>
                </div>
                <span className="text-xs text-gray-700" style={{ fontFamily: 'Albert Sans' }}>
                  +${addon.price.toFixed(2)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function ProductsStep({ data, onUpdate, onNext, onBack }: ProductsStepProps) {
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedCategory, setSelectedCategory] = useState<number>(0)
  const [cart, setCart] = useState<CartProduct[]>((data.products || []).map(p => ({ ...p, add_ons: p.add_ons || [], comment: p.comment || "" })))
  const [expandedProduct, setExpandedProduct] = useState<number | null>(null)
  const [quantities, setQuantities] = useState<Record<number, number>>({})
  const [optionQuantities, setOptionQuantities] = useState<Record<string, number>>({})
  const [selectedOptions, setSelectedOptions] = useState<Record<string, boolean>>({})

  // Drag and drop sensors
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  // Fetch categories
  const { data: categoriesData, isLoading: loadingCategories } = useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
      const response = await api.get('/admin/categories?limit=100')
      return response.data
    }
  })

  const categories = (categoriesData?.categories || []).filter(
    (category: Category) =>
      // Exclude "Healthy Choices" categories (flagged via is_healthy_choice or by name).
      // These are duplicate variants of the regular categories and cause confusion here.
      !category.is_healthy_choice &&
      !/healthy\s*choice/i.test(category.category_name || "")
  )

  // Set first category as default when categories load (only if no category is selected)
  useEffect(() => {
    if (categories.length > 0 && selectedCategory === 0 && !searchQuery) {
      // Don't auto-select if user hasn't interacted yet - let them choose "All Categories" first
      // Only auto-select if they've searched or interacted
    }
  }, [categories, selectedCategory, searchQuery])

  // Clear cart when customer changes (prices will be different)
  const prevCustomerIdRef = useRef<number | undefined>(data.customer_id)
  useEffect(() => {
    // Only clear cart if customer_id actually changed (not on initial load)
    if (data.customer_id && prevCustomerIdRef.current !== undefined && prevCustomerIdRef.current !== data.customer_id && cart.length > 0) {
      // Customer changed - clear cart since prices are customer-specific
      setCart([])
      onUpdate({ products: [] })
      toast.info("Cart cleared - prices updated for selected customer")
    }
    prevCustomerIdRef.current = data.customer_id
  }, [data.customer_id, cart.length])

  // Fetch products with customer-based pricing
  const { data: productsData, isLoading: loadingProducts } = useQuery({
    queryKey: ['products-for-quote', searchQuery, selectedCategory, data.customer_id],
    queryFn: async () => {
      const params = new URLSearchParams()
      params.append('status', '1') // Only active products
      params.append('limit', '1000') // Get all products for selection
      if (searchQuery) params.append('search', searchQuery)

      // Include customer_id to get customer-specific pricing (retail vs wholesale)
      if (data.customer_id) {
        params.append('customer_id', data.customer_id.toString())
      }

      // Use products-new endpoint which returns categories and options properly
      const response = await api.get(`/admin/products-new?${params.toString()}`)
      return response.data
    },
    enabled: true
  })

  const allProducts = productsData?.products || []

  // Filter products by selected category and ensure they have valid data
  // selectedCategory === 0  -> all products
  // selectedCategory === -1 -> products without any category (Uncategorised)
  const products = (selectedCategory === 0
    ? allProducts
    : selectedCategory === -1
      ? allProducts.filter((p: Product) => !p.categories || p.categories.length === 0)
      : allProducts.filter((p: Product) =>
        p.categories?.some(cat => cat.category_id === selectedCategory)
      )
  ).filter((p: Product) => {
    // Ensure product has required fields
    return p.product_id && p.product_name && p.product_price !== undefined && p.product_price !== null
  })

  // Helper function to generate a unique key for cart items based on product_id and options
  const generateCartItemKey = (productId: number, addOns: Array<{ product_option_id?: number, option_value_id?: number }>) => {
    if (!addOns || addOns.length === 0) {
      return `product_${productId}_no_options`
    }
    // Sort options by product_option_id and option_value_id to ensure consistent keys
    const sortedOptions = [...addOns]
      .sort((a, b) => {
        const aId = (a.product_option_id || 0) * 10000 + (a.option_value_id || 0)
        const bId = (b.product_option_id || 0) * 10000 + (b.option_value_id || 0)
        return aId - bId
      })
      .map(opt => `${opt.product_option_id}_${opt.option_value_id}`)
      .join('_')
    return `product_${productId}_${sortedOptions}`
  }

  // Helper function to check if two cart items are the same (same product + same options)
  const areCartItemsEqual = (item1: CartProduct, item2: CartProduct) => {
    if (item1.product_id !== item2.product_id) return false

    // Compare options
    const key1 = generateCartItemKey(item1.product_id, item1.add_ons || [])
    const key2 = generateCartItemKey(item2.product_id, item2.add_ons || [])
    return key1 === key2
  }

  const handleAddToCart = (product: Product) => {
    const quantity = quantities[product.product_id] || 1

    // Get selected options
    // IMPORTANT: option_price is the customer-specific final price (what user sees)
    // option_base_price is the base customer-type price (for backend calculation)
    const selectedOptionsList = product.options
      ?.filter(option => selectedOptions[`${product.product_id}-${option.product_option_id}`])
      .map(option => ({
        name: `${option.option_name}: ${option.option_value_name}`,
        price: parseFloat(option.option_price.toString()), // Use finalPrice (customer-specific) for display
        quantity: optionQuantities[`${product.product_id}-${option.product_option_id}`] || 1,
        product_option_id: option.product_option_id,
        option_value_id: option.option_value_id,
      })) || []

    const categoryName = product.categories && product.categories.length > 0
      ? product.categories[0].category_name
      : 'Uncategorized'

    // Prepare the new cart item
    let newCartItem: CartProduct

    if (selectedOptionsList.length > 0) {
      // Generate a unique name that includes all selected options
      const optionsName = selectedOptionsList.map(opt => opt.name).join(', ')
      const cartItemName = `${product.product_name} (${optionsName})`

      // Calculate prices
      // IMPORTANT: product_price from backend is already customer-specific (wholesale for wholesale customers)
      // Display price: final price with discounts (what user sees) - this should be customer-specific
      const displayPrice = parseFloat(product.product_price.toString())
      // Base price: customer-type price without additional discounts (for backend)
      // original_price is the base customer-type price (wholesale base or retail base) without additional discounts
      const basePrice = product.original_price || displayPrice

      // Calculate option prices
      const optionsDisplayTotal = selectedOptionsList.reduce((sum, opt) => {
        // Get display price (final price) for the option
        const optionDisplayPrice = parseFloat(opt.price.toString())
        return sum + (optionDisplayPrice * opt.quantity)
      }, 0)
      const totalDisplayPrice = displayPrice + optionsDisplayTotal

      // Use the quantity from the first option or default quantity
      const itemQuantity = selectedOptionsList[0]?.quantity || quantity

      newCartItem = {
        product_id: product.product_id,
        name: cartItemName,
        category: categoryName,
        price: displayPrice,   // Base product price only — add_ons carry their own prices
        base_price: basePrice,
        quantity,              // Use product quantity from the spinner
        comment: "",
        add_ons: selectedOptionsList.map(opt => {
          // Find the original option to get base price
          const originalOption = product.options?.find(o => o.option_value_id === opt.option_value_id)
          // Only use base_price when it is actually set and > 0.
          // option_base_price can be 0 (falsy) even when display price is $20, so use > 0 check.
          const optionBasePrice = Number(originalOption?.option_base_price) > 0
            ? Number(originalOption!.option_base_price)
            : Number(originalOption?.original_option_price) > 0
              ? Number(originalOption!.original_option_price)
              : parseFloat(opt.price.toString()) // Fall back to display price (e.g. $20)
          return {
            name: opt.name,
            price: parseFloat(opt.price.toString()), // Display price (e.g. $20)
            base_price: optionBasePrice,             // Always > 0
            quantity: opt.quantity,
            product_option_id: opt.product_option_id,
            option_value_id: opt.option_value_id,
          }
        }),
      }
    } else {
      // No options selected, add as regular product
      // Display price: final price with discounts (what user sees)
      const displayPrice = parseFloat(product.product_price.toString())
      // Base price: customer-type price without additional discounts (for backend)
      const basePrice = product.original_price || displayPrice

      newCartItem = {
        product_id: product.product_id,
        name: product.product_name,
        category: categoryName,
        price: displayPrice, // Display price (what user sees)
        base_price: basePrice, // Base price for backend discount calculation
        quantity,
        comment: "",
        add_ons: [],
      }
    }

    // Always add as a new item, do not merge
    setCart(prevCart => {
      const updatedCart = [...prevCart, newCartItem]
      onUpdate({ products: updatedCart })
      return updatedCart
    })
    
    toast.success(selectedOptionsList.length > 0
      ? "Product with options added to cart"
      : "Product added to cart")

    setQuantities({ ...quantities, [product.product_id]: 1 })
    setExpandedProduct(null)

    // Reset options selection
    if (product.options) {
      const resetOptions: Record<string, boolean> = {}
      const resetQuantities: Record<string, number> = {}
      product.options.forEach(option => {
        const key = `${product.product_id}-${option.product_option_id}`
        resetOptions[key] = false
        resetQuantities[key] = 1
      })
      setSelectedOptions({ ...selectedOptions, ...resetOptions })
      setOptionQuantities({ ...optionQuantities, ...resetQuantities })
    }
  }

  const handleRemoveFromCart = (index: number) => {
    setCart(cart.filter((_, i) => i !== index))
  }

  // All quantity handlers take an absolute value (typed or computed from +/- buttons)
  const handleQuantityChange = (productId: number, value: number) => {
    setQuantities({ ...quantities, [productId]: Math.max(1, value) })
  }

  const handleOptionQuantityChange = (key: string, value: number) => {
    setOptionQuantities({ ...optionQuantities, [key]: Math.max(1, value) })
  }

  const handleCartItemQuantityChange = (index: number, value: number) => {
    const newCart = [...cart]
    newCart[index].quantity = Math.max(1, value)
    setCart(newCart)
    onUpdate({ products: newCart })
  }

  const handleCartAddOnQuantityChange = (cartIndex: number, addonIndex: number, value: number) => {
    const newCart = [...cart]
    newCart[cartIndex].add_ons[addonIndex].quantity = Math.max(1, value)
    setCart(newCart)
    onUpdate({ products: newCart })
  }

  const handleCartCommentChange = (index: number, comment: string) => {
    const newCart = [...cart]
    newCart[index].comment = comment
    setCart(newCart)
    onUpdate({ products: newCart })
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event

    if (over && active.id !== over.id) {
      setCart((items) => {
        const oldIndex = parseInt(active.id.toString().replace('cart-item-', ''))
        const newIndex = parseInt(over.id.toString().replace('cart-item-', ''))
        return arrayMove(items, oldIndex, newIndex)
      })
    }
  }

  const calculateSubtotal = () => {
    return cart.reduce((sum, item) => {
      const itemTotal = item.price * item.quantity
      const addOnsTotal = item.add_ons.reduce((addOnSum, addOn) => addOnSum + (addOn.price * addOn.quantity), 0)
      return sum + itemTotal + addOnsTotal
    }, 0)
  }

  const handleProceed = () => {
    if (cart.length === 0) {
      alert("Please add at least one product to the quote")
      return
    }

    onUpdate({ products: cart })
    onNext()
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Left: Products List */}
      <div className="lg:col-span-2 space-y-4">
        <Card className="p-4 sm:p-6 bg-white border-gray-200">
          {/* Back Button */}
          <button
            onClick={onBack}
            className="flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-4"
          >
            <ChevronLeft className="h-5 w-5" />
            <span style={{ fontFamily: 'Albert Sans', fontWeight: 600 }}>Back</span>
          </button>

          {/* Search */}
          <div className="relative mb-6">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
            <Input
              placeholder="Search for Products.."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 h-11 border-gray-300"
              style={{ fontFamily: 'Albert Sans' }}
            />
          </div>

          {/* Category Tabs */}
          <div className="mb-6">
            <p className="text-sm text-gray-600 mb-2" style={{ fontFamily: 'Albert Sans' }}>
              Select Categories
            </p>
            {loadingCategories ? (
              <p className="text-sm text-gray-500">Loading categories...</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {/* <button
                  onClick={() => {
                    setSelectedCategory(0)
                    setSearchQuery("") // Clear search when selecting all
                  }}
                  className={`px-3 py-1.5 text-xs rounded-md border transition-all ${selectedCategory === 0
                    ? "bg-[#C62828] text-white border-[#C62828] shadow-sm"
                    : "bg-white text-gray-700 border-gray-300 hover:border-[#C62828] hover:bg-gray-50"
                    }`}
                  style={{ fontFamily: 'Albert Sans', fontWeight: 500 }}
                >
                  All Categories
                </button> */}
                {categories.map((category: Category) => (
                  <button
                    key={category.category_id}
                    onClick={() => {
                      setSelectedCategory(category.category_id)
                      setSearchQuery("") // Clear search when selecting category
                    }}
                    className={`px-3 py-1.5 text-xs rounded-md border transition-all ${selectedCategory === category.category_id
                      ? "bg-[#C62828] text-white border-[#C62828] shadow-sm"
                      : "bg-white text-gray-700 border-gray-300 hover:border-[#C62828] hover:bg-gray-50"
                      }`}
                    style={{ fontFamily: 'Albert Sans', fontWeight: 500 }}
                  >
                    {category.category_name}
                  </button>
                ))}
                {/* Uncategorised tab - products without any category */}
                <button
                  onClick={() => {
                    setSelectedCategory(-1)
                    setSearchQuery("") // Clear search when selecting category
                  }}
                  className={`px-3 py-1.5 text-xs rounded-md border transition-all ${selectedCategory === -1
                    ? "bg-[#C62828] text-white border-[#C62828] shadow-sm"
                    : "bg-white text-gray-700 border-gray-300 hover:border-[#C62828] hover:bg-gray-50"
                    }`}
                  style={{ fontFamily: 'Albert Sans', fontWeight: 500 }}
                >
                  Uncategorised
                </button>
              </div>
            )}
          </div>

          {/* Products Table */}
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700" style={{ fontFamily: 'Albert Sans' }}>
                    Product Name
                  </th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700 hidden md:table-cell" style={{ fontFamily: 'Albert Sans' }}>
                    Category
                  </th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700" style={{ fontFamily: 'Albert Sans' }}>
                    Price
                  </th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700" style={{ fontFamily: 'Albert Sans' }}>
                    Quantity
                  </th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700" style={{ fontFamily: 'Albert Sans' }}>

                  </th>
                </tr>
              </thead>
              <tbody>
                {loadingProducts ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-gray-500">
                      Loading products...
                    </td>
                  </tr>
                ) : products.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-gray-500">
                      No products found. Please try a different category or search term.
                    </td>
                  </tr>
                ) : (
                  products.map((product: Product) => (
                    <>
                      <tr key={product.product_id} className="border-b border-gray-100">
                        <td className="px-4 py-4">
                          <div className="flex items-center gap-2">
                            <span className="text-sm text-gray-900" style={{ fontFamily: 'Albert Sans' }}>
                              {product.product_name}
                            </span>
                            {product.options && product.options.length > 0 && (
                              <span className="text-xs text-[#C62828] cursor-help" title="Has options">ℹ️</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-4 hidden md:table-cell">
                          <span className="text-sm text-gray-700" style={{ fontFamily: 'Albert Sans' }}>
                            {product.categories && Array.isArray(product.categories) && product.categories.length > 0
                              ? product.categories.map((cat: any) => cat.category_name).join(', ')
                              : 'Uncategorized'}
                          </span>
                        </td>
                        <td className="px-4 py-4">
                          <span className="text-sm text-gray-900 font-medium" style={{ fontFamily: 'Albert Sans' }}>
                            ${product.product_price ? parseFloat(product.product_price.toString()).toFixed(2) : '0.00'}
                          </span>
                        </td>
                        <td className="px-4 py-4">
                          <div className="flex items-center gap-2 bg-gray-100 rounded-md w-fit">
                            <button
                              onClick={() => handleQuantityChange(product.product_id, (quantities[product.product_id] || 1) - 1)}
                              className="px-3 py-1 text-gray-600 hover:text-gray-900"
                            >
                              -
                            </button>
                            <QtyInput
                              value={quantities[product.product_id] || 1}
                              onCommit={(v) => handleQuantityChange(product.product_id, v)}
                              className="w-14 text-sm font-medium"
                            />
                            <button
                              onClick={() => handleQuantityChange(product.product_id, (quantities[product.product_id] || 1) + 1)}
                              className="px-3 py-1 text-gray-600 hover:text-gray-900"
                            >
                              +
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          {product.options && product.options.length > 0 ? (
                            <button
                              onClick={() => setExpandedProduct(expandedProduct === product.product_id ? null : product.product_id)}
                              className="text-[#C62828] hover:text-[#B71C1C] text-sm font-medium flex items-center gap-1"
                              style={{ fontFamily: 'Albert Sans' }}
                            >
                              <ShoppingCart className="h-4 w-4" />
                              {expandedProduct === product.product_id ? "Close" : "Add"}
                            </button>
                          ) : (
                            <button
                              onClick={() => handleAddToCart(product)}
                              className="text-[#C62828] hover:text-[#B71C1C] text-sm font-medium flex items-center gap-1"
                              style={{ fontFamily: 'Albert Sans' }}
                            >
                              <ShoppingCart className="h-4 w-4" />
                              Add
                            </button>
                          )}
                        </td>
                      </tr>
                      {expandedProduct === product.product_id && product.options && product.options.length > 0 && (
                        <tr>
                          <td colSpan={5} className="px-4 py-4 bg-gray-50">
                            <div className="border border-gray-200 rounded-lg p-4">
                              <p className="text-sm font-semibold text-gray-900 mb-3" style={{ fontFamily: 'Albert Sans' }}>
                                Select Options
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {product.options.map((option: any) => {
                                  const key = `${product.product_id}-${option.product_option_id}`
                                  const price = parseFloat(option.option_price.toString())
                                  return (
                                    <div key={key} className="flex items-center justify-between" onClick={(e) => e.stopPropagation()}>
                                      <div className="flex items-center gap-2">
                                        <Checkbox
                                          checked={selectedOptions[key] || false}
                                          onCheckedChange={(checked) =>
                                            setSelectedOptions({ ...selectedOptions, [key]: checked as boolean })
                                          }
                                        />
                                        <span className="text-sm text-gray-700" style={{ fontFamily: 'Albert Sans' }}>
                                          {option.option_name}: {option.option_value_name}{' '}
                                          <span className="text-gray-500">
                                            {option.option_price_prefix}${price.toFixed(2)}
                                          </span>
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-2 bg-white border border-gray-300 rounded-md" onClick={(e) => e.stopPropagation()}>
                                        <button
                                          onClick={(e) => { e.stopPropagation(); handleOptionQuantityChange(key, (optionQuantities[key] || 1) - 1) }}
                                          className="px-2 py-1 text-gray-600 hover:text-gray-900"
                                        >
                                          -
                                        </button>
                                        <QtyInput
                                          value={optionQuantities[key] || 1}
                                          onCommit={(v) => handleOptionQuantityChange(key, v)}
                                          className="w-14 py-1 text-sm text-gray-700"
                                        />
                                        <button
                                          onClick={(e) => { e.stopPropagation(); handleOptionQuantityChange(key, (optionQuantities[key] || 1) + 1) }}
                                          className="px-2 py-1 text-gray-600 hover:text-gray-900"
                                        >
                                          +
                                        </button>
                                      </div>
                                    </div>
                                  )
                                })}
                              </div>
                              <div className="mt-4 flex justify-end">
                                <button
                                  onClick={() => handleAddToCart(product)}
                                  className="text-[#C62828] hover:text-[#B71C1C] text-sm font-medium flex items-center gap-1"
                                  style={{ fontFamily: 'Albert Sans' }}
                                >
                                  <ShoppingCart className="h-4 w-4" />
                                  Add to Cart
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* Right: Order Summary */}
      <div className="lg:col-span-1">
        <Card className="p-4 sm:p-6 bg-white border-gray-200 lg:sticky lg:top-4">
          <h3 className="text-lg font-semibold text-gray-900 mb-4" style={{ fontFamily: 'Albert Sans', fontWeight: 600 }}>
            Order Summary
          </h3>

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={cart.map((_, index) => `cart-item-${index}`)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-4 mb-6">
                {cart.length === 0 ? (
                  <p className="text-sm text-gray-500 text-center py-8" style={{ fontFamily: 'Albert Sans' }}>
                    No products added yet
                  </p>
                ) : (
                  cart.map((item, index) => (
                    <SortableCartItem
                      key={`cart-item-${index}`}
                      item={item}
                      index={index}
                      onRemove={handleRemoveFromCart}
                      onQuantityChange={handleCartItemQuantityChange}
                      onAddOnQuantityChange={handleCartAddOnQuantityChange}
                      onCommentChange={handleCartCommentChange}
                    />
                  ))
                )}
              </div>
            </SortableContext>
          </DndContext>

          <div className="border-t border-gray-200 pt-4 space-y-2 mb-6">
            <div className="flex justify-between text-sm">
              <span className="text-gray-600" style={{ fontFamily: 'Albert Sans' }}>Subtotal</span>
              <span className="font-medium text-gray-900" style={{ fontFamily: 'Albert Sans' }}>
                ${calculateSubtotal().toFixed(2)}
              </span>
            </div>
          </div>

          <Button
            onClick={handleProceed}
            disabled={cart.length === 0}
            className="w-full bg-[#C62828] hover:bg-[#B71C1C] text-white rounded-full disabled:opacity-50"
            style={{
              fontFamily: 'Albert Sans',
              fontWeight: 600,
              height: '50px'
            }}
          >
            Proceed
          </Button>
        </Card>
      </div>
    </div>
  )
}

