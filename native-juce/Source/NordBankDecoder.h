#pragma once

#include "Sf2Engine.h"
#include <cstddef>
#include <cstdint>
#include <memory>
#include <string>

namespace nord {

class NordBankDecoder {
public:
    static bool isCbinContainer(const void* data, size_t sizeBytes) noexcept;

    static std::shared_ptr<const Sf2Bank> parseFromMemory(const std::string& sourceId,
                                                          const void* data,
                                                          size_t sizeBytes);
};

} // namespace nord
