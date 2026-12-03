// A program outside kth's tree that uses the shared kth libraries the way
// an outside consumer does: variable_uint_size from libinfrastructure.so,
// and three exported functions of libblockchain.so (save_utxo_bloom only by
// address, as k-nuth/kth#660 checked it against libblockchain.a).
#include <cstdint>
#include <cstdio>

#include <kth/blockchain/utxo_builder.hpp>
#include <kth/infrastructure/message/message_tools.hpp>

int main() {
    namespace message = kth::infrastructure::message;
    struct case_t { uint64_t value; size_t size; };
    case_t const cases[] = {
        {0, 1}, {0xfc, 1}, {0xfd, 3}, {0xffff, 3},
        {0x10000, 5}, {0xffffffff, 5}, {0x100000000, 9}};
    for (auto const& c : cases) {
        auto const got = message::variable_uint_size(c.value);
        if (got != c.size) {
            std::printf("variable_uint_size(%llu) is %zu, not %zu\n",
                static_cast<unsigned long long>(c.value), got, c.size);
            return 1;
        }
    }

    auto const save = &kth::blockchain::save_utxo_bloom;
    if (save == nullptr) {
        std::puts("save_utxo_bloom has no address");
        return 1;
    }
    std::printf("variable_uint_size: 7 sizes right\n");
    std::printf("embedded_bloom_available: %d\n",
        int(kth::blockchain::embedded_bloom_available()));
    std::printf("embedded_bloom_checkpoint_height: %u\n",
        unsigned(kth::blockchain::embedded_bloom_checkpoint_height()));
    std::printf("save_utxo_bloom: linked\n");
    return 0;
}
